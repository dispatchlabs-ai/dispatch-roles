---
name: narrated-demo
description: Produce a prerecorded product walkthrough with spoken narration, provenance tracking, independent review, and SHA-256 verified handoff.
---

# Make a Narrated Product Walkthrough

## 1. Plan and Rehearse
- Choose a real, end-to-end task the viewer can verify in the target app. Identify the environment, account role, visible starting state, and observable success signal.
- Verify the actual URL or native window against the intended environment before rehearsing or recording.
- Rehearse each action once on that surface, confirming images load, headings/labels match the audience's environment, and no private secrets appear on screen.
- Keep retry loops out of capture callbacks. If the app times out or fails during rehearsal, stop and report the environment, action, elapsed time, and visible error.

## 2. Generate Spoken Narration First
- Generate voice takes through the organization's coordinator-owned narration tool before locking picture or caption timing.
- Keep the same voice profile across every scene in a film or series and retain the returned take bytes alongside its provenance metadata (`voiceId`, `model`, exact script, and SHA-256).
- Check the first rendered line against the selected voice reference before recording the remaining scenes.

## 3. Record and Assemble
- Sign in before recording; frame the app cleanly (1440 × 900 at 1× scale for standard web walkthroughs) and exclude unrelated notifications or chrome unless required.
- Align pointer gestures and clicks with their spoken cues, wait for settled visual results, and leave enough dwell time for the viewer to read key text.
- Assemble scenes with Python / FFmpeg / ffprobe, verifying audio durations so no narration words are clipped and extending the final frame when needed.
- Keep discarded takes, intermediate recordings, and diagnostics in scratch — never in the delivery folder.

## 4. Independent Review and Verified Handoff
- Inspect the exact final MP4 (extracting cue frames with FFmpeg and checking audio alignment when headless) before handoff. Verify opening, every action and settled state, transitions, legibility, and audio clarity.
- Record the reviewed MP4's SHA-256 digest (`sha256sum`) and supply a neutral packet (artifact path, SHA-256, scene timings, brief) to an independent reviewer when required by the workflow.
- Deliver the exact reviewed bytes (matching SHA-256) to the requested destination (PR attachment, Slack thread, or viewer folder), leading with the outcome, runtime, and any open limitations.
