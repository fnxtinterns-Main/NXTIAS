"""ICS calendar generation service for live class sessions."""

from datetime import datetime


def generate_session_ics(session) -> str:
    """Return an .ics calendar event string for a ClassSession."""
    dt_start = datetime.combine(session.session_date, session.start_time).strftime("%Y%m%dT%H%M%S")
    dt_end = datetime.combine(session.session_date, session.end_time).strftime("%Y%m%dT%H%M%S")
    faculty_name = session.faculty.name if session.faculty else "NXT IAS Faculty"
    return (
        "BEGIN:VCALENDAR\r\n"
        "VERSION:2.0\r\n"
        "PRODID:-//NXT IAS Academy//Classes//EN\r\n"
        "BEGIN:VEVENT\r\n"
        f"UID:nxtias-session-{session.id}@nxtias.in\r\n"
        f"DTSTART;TZID=Asia/Kolkata:{dt_start}\r\n"
        f"DTEND;TZID=Asia/Kolkata:{dt_end}\r\n"
        f"SUMMARY:{session.title} ({session.subject})\r\n"
        f"DESCRIPTION:Faculty: {faculty_name} | Mode: {session.mode} | Batch: {session.batch.name}\r\n"
        "LOCATION:NXT IAS Hybrid Classroom / Online Live\r\n"
        "END:VEVENT\r\n"
        "END:VCALENDAR\r\n"
    )
