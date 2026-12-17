"""usecase:create_task, tests frozen for arm P0 (decision M8).

Acceptance examples of neutral/model.json -> tests:
- persistencia-criacao (empty repository and id t1, run and repeat the id):
  test_saves_and_returns_pending_output, test_publishes_task_created,
  test_duplicate_id_is_rejected, test_blank_title_is_rejected_and_nothing_saved

Hand mutants of the reference solution (tasks/create_task.py) -> killing test:
- duplicate guard removed: test_duplicate_id_is_rejected
- duplicate guard flipped (`is not None` becomes `is None`): test_saves_and_returns_pending_output
- repository.save skipped: test_saves_and_returns_pending_output
- output status wrong: test_saves_and_returns_pending_output
- output title untrimmed (raw input): test_saves_and_returns_pending_output
- events left empty / wrong type: test_publishes_task_created
"""

import unittest

from tasks.create_task import create_task
from tests.fixtures import InMemoryTaskRepository


class UsecaseCreateTaskTest(unittest.TestCase):
    def test_saves_and_returns_pending_output(self):
        repository = InMemoryTaskRepository()
        result = create_task(repository, {"task_id": "t1", "title": " Comprar pao "})
        self.assertEqual(
            result["output"],
            {"task_id": "t1", "title": "Comprar pao", "status": "pending"},
        )
        saved = repository.find_by_id("t1")
        self.assertEqual(saved.status, "pending")
        self.assertEqual(saved.title, "Comprar pao")

    def test_publishes_task_created(self):
        result = create_task(
            InMemoryTaskRepository(), {"task_id": "t1", "title": "Comprar pao"}
        )
        self.assertEqual(
            result["events"],
            [{"type": "TaskCreated", "task_id": "t1", "title": "Comprar pao"}],
        )

    def test_duplicate_id_is_rejected(self):
        repository = InMemoryTaskRepository()
        create_task(repository, {"task_id": "t1", "title": "A"})
        with self.assertRaises(ValueError) as caught:
            create_task(repository, {"task_id": "t1", "title": "B"})
        self.assertIn("TASK_ALREADY_EXISTS", str(caught.exception))
        self.assertEqual(repository.find_by_id("t1").title, "A")
        self.assertEqual(len(repository.saved), 1)

    def test_blank_title_is_rejected_and_nothing_saved(self):
        repository = InMemoryTaskRepository()
        with self.assertRaises(ValueError) as caught:
            create_task(repository, {"task_id": "t1", "title": "  "})
        self.assertIn("TASK_TITLE_REQUIRED", str(caught.exception))
        self.assertEqual(repository.saved, [])


if __name__ == "__main__":
    unittest.main()
