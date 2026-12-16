const express = require("express");
const router = express.Router();
const taskController = require("../controllers/taskController");

router.get("/", taskController.index);
router.get("/:id", taskController.show);
router.post("/", taskController.create);
router.post("/bulk", taskController.bulkCreate);
router.patch("/:id", taskController.update);
router.patch("/", taskController.updateTasks);
router.delete("/:id", taskController.deleteTask);
router.delete("/", taskController.deleteTasks);

module.exports = router;