const {userSchema} = require("../validation/userSchema");
const {taskSchema, patchTaskSchema} = require("../validation/taskSchema");

// jest.mock("express-xss-sanitizer", () => ({
//   xss: () => (_req, _res, next) => next()
// }));

describe("user object validation tests", () => {
  it("1. doesn't permit a trivial password", () => {
    const {error} = userSchema.validate(
      {name: "Bob", email: "bob@sample.com", password: "password"},
      {abortEarly: false}
    );
    expect(
      error.details.find((detail) => detail.context.key == "password")
    ).toBeDefined();
  });

  it("2.requires that an email be specified.", () => {
    const {error} = userSchema.validate(
      {name: "Bob", password: "password"},
      {abortEarly: false}
    );
    expect(
      error.details.find((detail) => detail.context.key == "email")
    ).toBeDefined();
  });

  it("3.does not accept an invalid email.", () => {
    const {error} = userSchema.validate(
      {name: "Bob", email: "bobsample.com", password: "password"},
      {abortEarly: false}
    );
    expect(
      error.details.find((detail) => detail.context.key == "email")
    ).toBeDefined();
  });

  it("4.requires a password.", () => {
    const {error} = userSchema.validate(
      {name: "Bob", email: "bob@sample.com"},
      {abortEarly: false}
    );
    expect(
      error.details.find((detail) => detail.context.key == "password")
    ).toBeDefined();
  });
  it("5.requires name.", () => {
    const {error} = userSchema.validate(
      {email: "bob@sample.com", password: "password123*"},
      {abortEarly: false}
    );
    expect(
      error.details.find((detail) => detail.context.key == "name")
    ).toBeDefined();
  });

  it("6.name must be valid(3 to 30 characters", () => {
    const {error} = userSchema.validate(
      {name: "ab", email: "bob@sample.com", password: "password123*"},
      {abortEarly: false}
    );
    expect(
      error.details.find((detail) => detail.context.key == "name")
    ).toBeDefined();
  });

  it("7.If validation is performed on a valid user object, error comes back falsy", () => {
    const {error} = userSchema.validate(
      {name: "Bob", email: "bob@sample.com", password: "Password123*"},
      {abortEarly: false}
    );
    expect(error).toBeFalsy();
  });

  it("8.requires a title.", () => {
    const {error} = taskSchema.validate(
      {isCompleted: false, priority: "medium"},
      {abortEarly: false}
    );
    expect(
      error.details.find((detail) => detail.context.key == "title")
    ).toBeDefined();
  });

  it("9.If an isCompleted value is specified, it must be valid", () => {
    const {error} = taskSchema.validate(
      {
        title: "Wash my Car",
        isCompleted: "not a boolean",
        priority: "medium"
      },
      {abortEarly: false}
    );
    expect(
      error.details.find((detail) => detail.context.key == "isCompleted")
    ).toBeDefined();
  });

  it("10.If an isCompleted value is not specified but the rest of the object is valid, a default of false is provided by validation.", () => {
    const {value} = taskSchema.validate(
      {title: "Wash my Car", priority: "medium"},
      {abortEarly: false}
    );
    expect(value.isCompleted).toBe(false);
  });

  it("11.If isCompleted in the provided object has the value true, it remains true after validation.", () => {
    const {value} = taskSchema.validate(
      {title: "Wash my Car", isCompleted: true, priority: "medium"},
      {abortEarly: false}
    );
    expect(value.isCompleted).toBe(true);
  });

  it("12.The patchTaskSchema does not require a title.", () => {
    const {error} = patchTaskSchema.validate(
      {isCompleted: true, priority: "medium"},
      {abortEarly: false}
    );
    expect(error).not.toBeDefined();
  });
  it("13.If no value is provided for isCompleted this remains undefined in the returned value.", () => {
    const {value} = patchTaskSchema.validate(
      {title: "Wash my Car", priority: "medium"},
      {abortEarly: false}
    );
    expect(value.isCompleted).not.toBeDefined();
  });
});
