---
name: aws-architecture-diagram
description: "Create or revise an AWS architecture diagram from deployed resources, infrastructure code, or a proposed design. Default to a zoomable SVG and a 2× PNG rendered from that SVG."
metadata:
  upstream: https://github.com/awslabs/agent-plugins/tree/6947600b07a9b527bb1048b6938eee046c9d36f1/plugins/deploy-on-aws/skills/aws-architecture-diagram
---

<!-- Adapted from AWS Labs. -->

# AWS Architecture Diagrams

## 1. Ground Every Path in Real Evidence
- Default to **one self-contained zoomable SVG and a 2× high-resolution PNG rendered from that exact SVG**. Skip this skill for inventory-only or cost-only questions unless a diagram is requested.
- For deployed systems, trace actual listeners, targets, routes, VPC/subnet placement, and storage relationships from verified live snapshots.
- For codebases, inspect Terraform/OpenTofu, CloudFormation, CDK, and container definitions, distinguishing live vs. configured vs. proposed resources.
- Never invent connections or dump raw IDs, hashes, secret names, alarms, or itemized lists onto the canvas.

## 2. Draw Left-to-Right, Outside-In
1. Place external users, clients, and third-party systems on the left outside the AWS Cloud boundary.
2. Draw the AWS Cloud boundary, VPCs, and public/private/isolated subnets moving progressively left-to-right from ingress to compute to data.
3. Label arrows concisely with protocols, hostnames, routes, or actions; keep the true direction of traffic, egress, and replies accurate.
4. Use a clean white canvas, dark sans-serif text (`Helvetica`/`Arial`), clear title + thin orange rule, official AWS vector icons with short labels below, and light subnet tints.
5. Include a compact horizontal key for path types (public, private, dependency/egress, exception) using both labels and color; avoid crossing lines and label collisions.

## 3. Render and Visually Verify
- Create a valid native SVG with explicit `width`, `height`, matching `viewBox`, selectable text, embedded vector `<defs>`/`<use>` icons, `<title>`, and `<desc>`. Keep external remote URLs and scripts out of the SVG.
- Render the 2× PNG directly from the final SVG (e.g., `rsvg-convert --zoom=2 input.svg -o input.png`).
- Visually inspect the rendered PNG at fit-to-window and full resolution to catch clipped text, colliding arrows, or misaligned labels. Fix the SVG source and re-render after every change — never deliver a stale PNG.
- Link both the SVG and PNG, and display the PNG inline when supported by the target surface.
