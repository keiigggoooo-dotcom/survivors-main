import datetime as dt
import json
from pathlib import Path
import runpy
import unittest

stats = runpy.run_path(str(Path(__file__).with_name("mail-stats.py")))


def line(when, **values):
    row = dict(event="ro_mail_blocks", minute=when, invalid_domain=1, rate_limited=2,
               turnstile_failed=3, dns_error=4)
    row.update(values)
    return json.dumps(row)


class MailStatsTest(unittest.TestCase):
    start = dt.datetime(2026, 12, 17, tzinfo=stats["TAIPEI"])
    end = start + dt.timedelta(hours=1)

    def test_local_midnight_and_exclusive_end(self):
        rows = [line("2026-12-16T15:59:00Z"), line("2026-12-16T16:00:00.000Z"),
                line("2026-12-16T16:59:00Z"), line("2026-12-16T17:00:00Z")]
        self.assertEqual(stats["totals"](rows, self.start, self.end),
                         dict(invalid_domain=2, rate_limited=4, turnstile_failed=6, dns_error=8))

    def test_ignore_unknown_events_and_bad_data_without_echoing_them(self):
        stamp = "2026-12-16T16:30:00Z"
        rows = ["incomplete", "[]", line("bad time"), line(stamp, event="other"),
                line(stamp, rate_limited=-1), line(stamp, turnstile_failed=True),
                line(stamp, dns_error="private@example.test")]
        self.assertEqual(stats["totals"](rows, self.start, self.end),
                         dict(invalid_domain=0, rate_limited=0, turnstile_failed=0, dns_error=0))


if __name__ == "__main__":
    unittest.main()
