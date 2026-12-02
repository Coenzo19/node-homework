require("dotenv").config();
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL; // point to the test database!
const prisma = require("../db/prisma");
const httpMocks = require("node-mocks-http");
const EventEmitter = require("events").EventEmitter;
const waitForRouteHandlerCompletion = require("./waitForRouteHandlerCompletion");
const {
  index,
  show,
  create,
  update,
  deleteTask
} = require("../controllers/taskController");
// jest.mock("express-xss-sanitizer", () => ({
//   xss: () => (_req, _res, next) => next()
// }));
// a few useful globals
let user1 = null;
let user2 = null;
let saveRes = null;
let saveData = null;
let saveTaskId = null;

beforeAll(async () => {
  // clear database
  await prisma.task.deleteMany(); // delete all tasks
  await prisma.user.deleteMany(); // delete all users
  user1 = await prisma.user.create({
    data: {name: "Bob", email: "bob@sample.com", hashedPassword: "nonsense"}
  });
  user2 = await prisma.user.create({
    data: {name: "Alice", email: "alice@sample.com", hashedPassword: "nonsense"}
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("testing task creation", () => {
  it("14. cant create a task without a user id", async () => {
    const req = httpMocks.createRequest({
      method: "POST",
      body: {title: "first task"}
    });
    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    expect.assertions(1);
    try {
      await waitForRouteHandlerCompletion(create, req, saveRes);
    } catch (e) {
      expect(e.name).toBe("TypeError");
    }
  });

  it("15. can't create a task with a bogus user id.", async () => {
    const req = httpMocks.createRequest({
      method: "POST",
      body: {title: "first task"},
      user: {id: 100}
    });
    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    expect.assertions(1);
    try {
      await waitForRouteHandlerCompletion(create, req, saveRes);
    } catch (e) {
      expect(e.name).toBe("PrismaClientKnownRequestError");
    }
  });

  it("16. have a valid user id, create() succeeds.", async () => {
    const req = httpMocks.createRequest({
      method: "POST",
      body: {title: "correct title"},
      user: {id: user1.id}
    });

    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    expect.assertions(1);
    try {
      await waitForRouteHandlerCompletion(create, req, saveRes);
      expect(saveRes.statusCode).toBe(201);
    } catch (e) {
      console.log(e);
    }
  });

  it("17. object returned from the create() call has the expected title.", async () => {
    saveData = saveRes._getJSONData();
    expect(saveData.title).toBe("correct title");
  });

  it("18. object has the right value for isCompleted.", async () => {
    saveData = saveRes._getJSONData();
    expect(saveData.isCompleted).toBe(false);
  });

  it("19. object does not have any value for userId", async () => {
    saveTaskId = saveRes._getJSONData().id;
    expect(saveRes._getJSONData().userId).not.toBeDefined();
  });
});

describe("test getting created tasks", () => {
  it("20. can't get a list of tasks without a user id.", async () => {
    const req = httpMocks.createRequest({
      method: "GET"
    });

    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    expect.assertions(1);
    try {
      await waitForRouteHandlerCompletion(index, req, saveRes);
    } catch (e) {
      expect(e.name).toBe("TypeError");
    }
  });

  it("21. If you use user1's id on index() the call returns a 200 status.", async () => {
    const req = httpMocks.createRequest({
      method: "GET"
    });
    req.user = {id: user1.id};
    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    await waitForRouteHandlerCompletion(index, req, saveRes);
    expect(saveRes.statusCode).toBe(200);
  });

  it("22. The returned object has a tasks array of length 1.", async () => {
    saveData = saveRes._getJSONData();
    expect(saveData.tasks).toHaveLength(1);
  });
  it("23. title in the first array object is as expected.", async () => {
    saveData = saveRes._getJSONData();
    expect(saveData.tasks[0].title).toBe("correct title");
  });
  it("24. first array object does not contain a userId.", async () => {
    saveData = saveRes._getJSONData();

    expect(saveData.tasks[0]).not.toHaveProperty("userId");
  });

  it("25. If you get the list of tasks using the userId from user2, you get a 404", async () => {
    const req = httpMocks.createRequest({
      method: "GET",
      user: {id: user2.id}
    });

    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    expect.assertions(1);
    await waitForRouteHandlerCompletion(index, req, saveRes);

    expect(saveRes.statusCode).toBe(404);
  });

  it("26. can retrieve the created task using show()", async () => {
    const req = httpMocks.createRequest({
      method: "GET",
      params: {id: saveTaskId.toString()},
      user: {id: user1.id}
    });

    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    expect.assertions(1);
    await waitForRouteHandlerCompletion(show, req, saveRes);
    expect(saveRes.statusCode).toBe(200);
  });

  it("27. User2 can't retrieve this task entry. You should get a 404.", async () => {
    const req = httpMocks.createRequest({
      method: "GET",
      params: {id: saveTaskId},
      user: {id: user2.id}
    });

    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    expect.assertions(1);
    await waitForRouteHandlerCompletion(show, req, saveRes);
    expect(saveRes.statusCode).toBe(404);
  });
});
describe("test getting created tasks", () => {
  it("28. User1 can set the task corresponding to saveTaskId to isCompleted: true.", async () => {
    const req = httpMocks.createRequest({
      body: {
        isCompleted: true
      },
      params: {id: saveTaskId},
      user: {id: user1.id}
    });
    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    expect.assertions(1);
    await waitForRouteHandlerCompletion(update, req, saveRes);
    saveData = saveRes._getJSONData();
    expect(saveData.isCompleted).toBe(true);
  });

  it("29. User2 can't do this.", async () => {
    const req = httpMocks.createRequest({
      body: {
        isCompleted: true
      },
      params: {id: saveTaskId},
      user: {id: user2.id}
    });
    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    await waitForRouteHandlerCompletion(update, req, saveRes);

    expect(saveRes.statusCode).toBe(404);
  });

  it("30. User2 can't delete this task.", async () => {
    const req = httpMocks.createRequest({
      body: {
        isCompleted: true
      },
      params: {id: saveTaskId},
      user: {id: user2.id}
    });
    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    await waitForRouteHandlerCompletion(deleteTask, req, saveRes);

    expect(saveRes.statusCode).toBe(404);
  });

  it("31. User1 can delete this task.", async () => {
    const req = httpMocks.createRequest({
      body: {
        isCompleted: true
      },
      params: {id: saveTaskId},
      user: {id: user1.id}
    });
    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    await waitForRouteHandlerCompletion(deleteTask, req, saveRes);

    expect(saveRes.statusCode).toBe(200);
  });
  it("32. Retrieving user1's tasks now returns a 404.", async () => {
    const req = httpMocks.createRequest({
      params: {id: saveTaskId},
      user: {id: user1.id}
    });
    saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
    await waitForRouteHandlerCompletion(show, req, saveRes);

    expect(saveRes.statusCode).toBe(404);
  });
});
