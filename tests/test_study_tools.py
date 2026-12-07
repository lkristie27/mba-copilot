"""Tests for the study tools: exam prep and the deadline tracker."""

from __future__ import annotations

import asyncio
from typing import Any
from unittest import mock

from serverless.backend import index as backend


def _chunk(i: int, score: float, doc: str = "doc") -> dict[str, Any]:
    return {
        "id": f"{doc}_chunk_{i}",
        "score": score,
        "text": f"passage {i}",
        "filename": f"Course/{doc}.pdf",
        "document_id": doc,
        "metadata": {},
    }


def _run(mode: str, message: str, results: list[list[dict[str, Any]]]) -> tuple[Any, Any, Any]:
    """Run the chat endpoint in a mode; each search returns the next list in ``results``."""
    answer = mock.MagicMock(return_value="answer")
    search = mock.MagicMock(side_effect=results)
    with (
        mock.patch.object(backend, "generate_embedding", return_value=[0.0]),
        mock.patch.object(backend, "query_similar", search),
        mock.patch.object(backend, "generate_answer", answer),
    ):
        request = backend.ChatRequest(
            message=message, mode=mode, history=[{"role": "user", "content": "old"}]
        )
        response = asyncio.run(backend.chat(request))
    return response, answer, search


def test_exam_prep_runs_three_searches_and_sends_the_task() -> None:
    """Exam prep searches three ways and sends its own task, without the chat history."""
    response, answer, search = _run(
        "exam_prep", "B8609 Session 1", [[_chunk(1, 0.5)], [_chunk(2, 0.4)], [_chunk(3, 0.3)]]
    )
    assert search.call_count == 3
    question = answer.call_args.args[0]
    assert "exam prep" in question and "B8609 Session 1" in question
    assert "Answer key" in question and "Never invent" in question
    assert answer.call_args.kwargs["history"] is None  # the tool stands on its own
    assert answer.call_args.kwargs["max_tokens"] == 2500
    assert len(response.sources) == 3
    assert response.events == []


def test_deadlines_merges_searches_keeps_best_score_once() -> None:
    """The tracker merges its searches: each passage once, at its best score, above the bar."""
    dup_low, dup_high = _chunk(1, 0.25), _chunk(1, 0.6)
    results = [[dup_low], [dup_high], [_chunk(2, 0.3)], [_chunk(3, 0.05)]]
    response, answer, search = _run("deadlines", "", results)
    assert search.call_count == len(backend.DEADLINE_QUERIES)
    scores = [s["score"] for s in response.sources]
    assert scores == [0.6, 0.3]  # duplicate kept once at its best; 0.05 is under the bar
    assert "| Course | Deliverable | Due | Points / weight | Source |" in answer.call_args.args[0]


def test_deadlines_with_only_weak_matches_flags_them() -> None:
    """With no passage above the bar, the closest go, flagged as weak."""
    response, _, _ = _run("deadlines", "B8609", [[_chunk(1, 0.1)], [], [], []])
    assert response.weak_matches is True
    assert len(response.sources) == 1


def test_unknown_mode_is_a_plain_chat() -> None:
    """An unknown mode falls back to a plain chat with its history."""
    _, answer, search = _run("something", "What is RAG?", [[_chunk(1, 0.9)]])
    assert search.call_count == 1
    assert answer.call_args.args[0] == "What is RAG?"
    assert answer.call_args.kwargs["history"] == [{"role": "user", "content": "old"}]


def test_deadline_task_never_asks_to_infer_dates() -> None:
    """The tracker task forbids inferred dates and says to mark missing ones."""
    text = backend.mode_instructions("deadlines", "")
    assert "Never infer" in text and "Not stated" in text


def test_deadline_answer_is_split_into_text_and_calendar_events() -> None:
    """The json block leaves the visible answer and becomes calendar events."""
    raw = (
        "| Course | Deliverable | Due | Points / weight | Source |\n|---|---|---|---|---|\n"
        "| B8609 | Deck | Dec 9 | 25 | s.pdf |\n\n"
        '```json\n[{"course": "B8609", "deliverable": "Deck", "date": "2026-12-09",'
        ' "time": "14:20", "source": "s.pdf"}]\n```'
    )
    text, events = backend.split_events(raw)
    assert "```" not in text and text.startswith("| Course")
    assert events == [
        {
            "course": "B8609",
            "deliverable": "Deck",
            "date": "2026-12-09",
            "time": "14:20",
            "source": "s.pdf",
        }
    ]


def test_bad_dates_are_dropped_and_bad_times_become_all_day() -> None:
    """A slip in the model's json can't put a wrong date in the calendar."""
    raw = (
        "table\n```json\n["
        '{"deliverable": "a", "date": "2026-02-30"},'
        '{"deliverable": "b", "date": "Dec 9"},'
        '{"deliverable": "c", "date": "2026-12-09", "time": "25:00"},'
        '{"deliverable": "d", "date": "2026-12-10", "time": null},'
        '"not a row"]\n```'
    )
    _, events = backend.split_events(raw)
    assert [(e["deliverable"], e["time"]) for e in events] == [("c", None), ("d", None)]


def test_broken_or_missing_json_gives_no_events() -> None:
    """Without a usable json block the answer is kept and nothing goes to the calendar."""
    assert backend.split_events("just a table") == ("just a table", [])
    text, events = backend.split_events("table\n```json\n[{oops\n```")
    assert (text, events) == ("table", [])


def test_deadline_endpoint_returns_events_and_hides_the_json() -> None:
    """The chat endpoint strips the json block from the tracker's answer."""
    answer = mock.MagicMock(
        return_value='T\n```json\n[{"deliverable": "Deck", "date": "2026-12-09"}]\n```'
    )
    with (
        mock.patch.object(backend, "generate_embedding", return_value=[0.0]),
        mock.patch.object(backend, "query_similar", return_value=[_chunk(1, 0.5)]),
        mock.patch.object(backend, "generate_answer", answer),
    ):
        response = asyncio.run(backend.chat(backend.ChatRequest(message="", mode="deadlines")))
    assert response.answer == "T"
    assert response.events[0]["date"] == "2026-12-09"
