"""entity:Task, tests frozen for arm P0 (decision M8: API in the plan's Task 5).

Acceptance examples of neutral/model.json -> tests:
- titulo-invalido (invariant:Task/titulo-obrigatorio): test_empty_title_is_rejected,
  test_whitespace_only_title_is_rejected
- criacao (method Task.create): test_create_is_pending_with_trimmed_title,
  test_create_records_task_created, test_pull_events_clears_the_list

Hand mutants of the reference solution (tasks/task.py) -> killing test:
- guard removed (no ValueError for blank title): test_empty_title_is_rejected
- guard compares the raw title (`title == ""`): test_whitespace_only_title_is_rejected
- stored title not stripped: test_create_is_pending_with_trimmed_title
- initial status "completed": test_create_is_pending_with_trimmed_title
- TaskCreated event with type TaskCompleted: test_create_records_task_created
- TaskCreated event with the untrimmed title: test_create_records_task_created
- pull_events does not clear: test_pull_events_clears_the_list
"""

import unittest

from tasks.task import Task


class EntityTaskTest(unittest.TestCase):
    def test_empty_title_is_rejected(self):
        with self.assertRaises(ValueError) as caught:
            Task.create(id="t1", title="")
        self.assertIn("TASK_TITLE_REQUIRED", str(caught.exception))

    def test_whitespace_only_title_is_rejected(self):
        with self.assertRaises(ValueError) as caught:
            Task.create(id="t1", title="   \t ")
        self.assertIn("TASK_TITLE_REQUIRED", str(caught.exception))

    def test_create_is_pending_with_trimmed_title(self):
        task = Task.create(id="t1", title="  Comprar pao  ")
        self.assertEqual(task.id, "t1")
        self.assertEqual(task.title, "Comprar pao")
        self.assertEqual(task.status, "pending")

    def test_create_records_task_created(self):
        task = Task.create(id="t1", title="  Comprar pao  ")
        self.assertEqual(
            task.pull_events(),
            [{"type": "TaskCreated", "task_id": "t1", "title": "Comprar pao"}],
        )

    def test_pull_events_clears_the_list(self):
        task = Task.create(id="t1", title="x")
        self.assertEqual(len(task.pull_events()), 1)
        self.assertEqual(task.pull_events(), [])


if __name__ == "__main__":
    unittest.main()
