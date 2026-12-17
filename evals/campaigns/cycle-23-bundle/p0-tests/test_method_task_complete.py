"""method:Task.complete, tests frozen for arm P0 (decision M8).

Acceptance examples of neutral/model.json -> tests:
- conclusao (given a pending task, complete and complete again): test_complete_moves_to_completed,
  test_complete_records_task_completed, test_second_complete_is_rejected,
  test_rejected_complete_changes_nothing

Hand mutants of the reference solution (tasks/task.py) -> killing test:
- guard flipped (`!=` becomes `==`): test_complete_moves_to_completed
- guard removed: test_second_complete_is_rejected
- state stays pending / wrong state: test_complete_moves_to_completed
- TaskCompleted event with type TaskCreated: test_complete_records_task_completed
- event payload with the wrong task id: test_complete_records_task_completed
- event appended even when rejected: test_rejected_complete_changes_nothing
"""

import unittest

from tasks.task import Task


def pending_task():
    task = Task.create(id="t1", title="Comprar pao")
    task.pull_events()
    return task


class MethodTaskCompleteTest(unittest.TestCase):
    def test_complete_moves_to_completed(self):
        task = pending_task()
        task.complete()
        self.assertEqual(task.status, "completed")

    def test_complete_records_task_completed(self):
        task = pending_task()
        task.complete()
        self.assertEqual(task.pull_events(), [{"type": "TaskCompleted", "task_id": "t1"}])

    def test_second_complete_is_rejected(self):
        task = pending_task()
        task.complete()
        with self.assertRaises(ValueError) as caught:
            task.complete()
        self.assertIn("TASK_ALREADY_COMPLETED", str(caught.exception))

    def test_rejected_complete_changes_nothing(self):
        task = pending_task()
        task.complete()
        task.pull_events()
        with self.assertRaises(ValueError):
            task.complete()
        self.assertEqual(task.status, "completed")
        self.assertEqual(task.pull_events(), [])


if __name__ == "__main__":
    unittest.main()
