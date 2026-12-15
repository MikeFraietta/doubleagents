# Double Agents Athletic Club

Static site for doubleagents.nyc, hosted on GitHub Pages from the repo root of the main branch. There is no build step. Open index.html in a browser to preview it.

## Current state

The page promotes one youth soccer tournament for Brooklyn and Manhattan, one tournament at a time. No date, field, age group or fee has been confirmed, so every detail reads "To be announced" and the page is in interest-only mode.

- The model: Double Agents fills the roster, hires one paid coach and covers the tournament entry. Families pay only after the roster is confirmed and they authorize the fee. An interest submission is not a registration.
- The static site collects no information about children and takes no payments.
- The interest form at #interest is disabled ("Interest list opening soon"). GitHub Pages has no form backend, and the old Netlify Forms setup does not work here, so nothing is sent or saved and the page never shows a success message. Do not enable the form until a working endpoint has been verified with a real test submission.
- doubleagents.club redirects to https://doubleagents.nyc/#interest, so keep an element with id="interest".

## Files

- index.html: page content
- club.css: layout and typography
- club.js: mobile menu, and a guard that stops the disabled form from submitting
- assets/: Anton font (SIL OFL license in OFL.txt), logo mark, hero art
- CNAME: custom domain for GitHub Pages

## Before opening registration

Confirm the date, field, age group, format and total fee, then replace the "To be announced" values in index.html. Wire the interest form to an endpoint that stores submissions, and show confirmation only after a saved response. Collect player details only in a separate private registration system, never in this repo or the public page.
