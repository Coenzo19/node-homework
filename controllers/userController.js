const crypto = require("crypto");
const util = require("util");
const scrypt = util.promisify(crypto.scrypt);
const {userSchema} = require("../validation/userSchema");
const prisma = require("../db/prisma");
const {randomUUID} = require("crypto");
const jwt = require("jsonwebtoken");
const {StatusCodes} = require("http-status-codes");
const {OAuth2Client} = require("google-auth-library");
const googleClient = new OAuth2Client(
  process.env.CLIENT_ID,
  process.env.CLIENT_SECRET,
  "postmessage"
);
const cookieFlags = (req) => {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production", // only when HTTPS is available
    sameSite: "Strict"
  };
};

const setJwtCookie = (req, res, user) => {
  // Sign JWT
  const payload = {id: user.id, csrfToken: randomUUID()};
  const token = jwt.sign(payload, process.env.JWT_SECRET, {expiresIn: "1h"}); // 1 hour expiration
  // Set cookie.  Note that the cookie flags have to be different in production and in test.
  res.cookie("jwt", token, {...cookieFlags(req), maxAge: 3600000}); // 1 hour expiration
  return payload.csrfToken; // this is needed in the body returned by logon() or register()
};

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function comparePassword(inputPassword, storedHash) {
  const [salt, key] = storedHash.split(":");
  const keyBuffer = Buffer.from(key, "hex");
  const derivedKey = await scrypt(inputPassword, salt, 64);
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

async function register(req, res, next) {
  let isPerson = false;
  if (req.body.recaptchaToken) {
    const token = req.body.recaptchaToken;
    const params = new URLSearchParams();
    params.append("secret", process.env.RECAPTCHA_SECRET);
    params.append("response", token);
    params.append("remoteip", req.ip);
    const response = await fetch(
      // might throw an error that would cause a 500 from the error handler
      "https://www.google.com/recaptcha/api/siteverify",
      {
        method: "POST",
        body: params.toString(),
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        }
      }
    );
    const data = await response.json();
    if (data.success) isPerson = true;
    delete req.body.recaptchaToken;
  } else if (
    process.env.RECAPTCHA_BYPASS &&
    req.get("X-Recaptcha-Test") === process.env.RECAPTCHA_BYPASS
  ) {
    // might be a test environment
    isPerson = true;
  }
  if (!isPerson) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      message: "Bot verification failed. Please complete the reCAPTCHA."
    });
  }

  const {error, value} = userSchema.validate(req.body, {abortEarly: false});
  if (error) {
    return res.status(400).json({
      message: "Validation failed",
      details: error.details
    });
  }
  let newUser = null;
  value.hashedPassword = await hashPassword(value.password);

  try {
    const result = await prisma.$transaction(async (tx) => {
      newUser = await tx.user.create({
        data: {
          name: value.name,
          email: value.email,
          hashedPassword: value.hashedPassword
        },
        select: {
          name: true,
          email: true,
          id: true
        }
      });
      const welcomeTasks = [
        {
          title: "Complete your profile",
          userId: newUser.id,
          priority: "medium"
        },
        {title: "Add your first task", userId: newUser.id, priority: "high"},
        {title: "Explore the app", userId: newUser.id, priority: "low"}
      ];
      await tx.task.createMany({
        data: welcomeTasks
      });

      const getWelcomeTasks = await tx.task.findMany({
        where: {
          title: {
            in: welcomeTasks.map((t) => t.title)
          },
          userId: newUser.id
        },
        select: {
          id: true,
          title: true,
          isCompleted: true,
          userId: true,
          priority: true
        }
      });
      return {user: newUser, getWelcomeTasks};
    });

    return res.status(201).json({
      user: result.user,
      welcomeTasks: result.getWelcomeTasks,
      transactionStatus: "success",
      csrfToken: setJwtCookie(req, res, result.user)
    });
  } catch (err) {
    if (err.name === "PrismaClientKnownRequestError" && err.code === "P2002") {
      return res.status(400).json({
        error: "User with this email already exists"
      });
    } else {
      return next(err);
    }
  }
}

async function logon(req, res) {
  if (!req.body.email) {
    return res.status(401).send();
  }

  const email = req.body.email.toLowerCase();
  try {
    const user = await prisma.user.findUnique({
      where: {email},
      select: {
        id: true,
        name: true,
        email: true,
        hashedPassword: true,
        oAuthUser: true
      }
    });

    if (user === null || user.oAuthUser === true) {
      return res.status(401).send();
    }
    const goodCredentials = await comparePassword(
      req.body.password,
      user.hashedPassword
    );
    if (!goodCredentials) {
      return res.status(401).send();
    }

    return res.status(200).json({
      name: user.name,
      email: user.email,
      csrfToken: setJwtCookie(req, res, user)
    });
  } catch (e) {
    return res.status(500).json({message: e.message});
  }
}

function logoff(req, res) {
  res.clearCookie("jwt", cookieFlags(req));
  return res.status(200).send();
}

async function show(req, res) {
  const userId = parseInt(req.params.id);

  if (isNaN(userId)) {
    return res.status(400).json({error: "Invalid user ID"});
  }

  if (userId !== global.user_id) {
    return res.status(403).json({error: "Forbidden"});
  }

  const user = await prisma.user.findUnique({
    where: {id: userId},
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      Task: {
        where: {isCompleted: false},
        select: {
          id: true,
          title: true,
          priority: true,
          createdAt: true
        },
        orderBy: {
          createdAt: "desc"
        },
        take: 5
      }
    }
  });
  if (!user) {
    return res.status(404).json({
      message: "User not found"
    });
  }
  return res.status(200).json(user);
}
async function googleLogon(req, res, next) {
  try {
    const {tokens} = await googleClient.getToken(req.body.code);

    const ticket = await googleClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: process.env.CLIENT_ID
    });
    const payload = ticket.getPayload();

    if (!payload.email || !payload.email_verified) {
      return res.status(400).json({
        message: "missing email or email verification"
      });
    }

    const user = await prisma.user.findUnique({
      where: {email: payload.email},
      select: {
        id: true,
        name: true,
        email: true,
        hashedPassword: true,
        oAuthUser: true
      }
    });

    if (user === null) {
      const oAuthUser = {
        name: payload.name,
        email: payload.email,
        password: randomUUID()
      };
      const {error, value} = userSchema.validate(oAuthUser, {
        abortEarly: false
      });
      if (error) {
        return res.status(400).json({
          message: "Validation failed",
          details: error.details
        });
      }

      const result = await prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            name: value.name,
            email: value.email,
            hashedPassword: value.password,
            oAuthUser: true
          },
          select: {
            name: true,
            email: true,
            id: true
          }
        });
        const welcomeTasks = [
          {
            title: "Complete your profile",
            userId: newUser.id,
            priority: "medium"
          },
          {title: "Add your first task", userId: newUser.id, priority: "high"},
          {title: "Explore the app", userId: newUser.id, priority: "low"}
        ];
        await tx.task.createMany({
          data: welcomeTasks
        });

        const getWelcomeTasks = await tx.task.findMany({
          where: {
            title: {
              in: welcomeTasks.map((t) => t.title)
            },
            userId: newUser.id
          },
          select: {
            id: true,
            title: true,
            isCompleted: true,
            userId: true,
            priority: true
          }
        });
        return {user: newUser, getWelcomeTasks};
      });

      return res.status(201).json({
        user: result.user,
        welcomeTasks: result.getWelcomeTasks,
        transactionStatus: "success",
        csrfToken: setJwtCookie(req, res, result.user)
      });
    }
    if (user && user.oAuthUser === false) {
      return res.status(400).json({
        message: "please log in using the normal login"
      });
    }
    return res.status(200).json({
      name: user.name,
      email: user.email,
      csrfToken: setJwtCookie(req, res, user)
    });
  } catch (e) {
    return next(e);
  }
}

module.exports = {register, logon, logoff, show, googleLogon};
