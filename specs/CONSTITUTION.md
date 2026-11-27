# CONSTITUTION: Unified OpenCut Creative Suite

This document establishes the non-negotiable principles, standards, and invariant rules for building the Next-Gen OpenCut Creative Suite, combining the modular web/desktop architecture of OpenCut with the high-performance Rust creative kernels from the Storytold ArtCraft ecosystem.

## 1. Core Invariants (Non-Negotiables)

1. **Specification-Driven (Spec-Kit Rule):**
   - No code is written or merged without a documented Specification (`SPEC.md`), Architectural Blueprint (`PLAN.md`), and actionable Task Checklist (`TASKS.md`).
   - Every architectural divergence must be recorded via an Architecture Decision Record (ADR).

2. **Disciplined Agent Engineering (Superpowers Rule):**
   - Complex integrations must be implemented in small, isolated, independently testable phases.
   - We do not brute-force clone and compile monolithic foreign repositories indiscriminately. Instead, we perform **Surgical Core Extraction** (isolating algorithms, shader pipelines, and data models).

3. **Separation of Presentation and Computation:**
   - The UI layer (Next.js / React / Tailwind) handles user interaction, state reflection, and preview orchestration.
   - Heavy media processing, shader execution, timeline interpolation, and video encoding MUST reside in the native compute layer (Rust / WGPU / FFmpeg / WebCodecs).
   - The UI must never block the main thread during asset decoding or timeline playback.

4. **Headless & Automation First:**
   - Every action available in the GUI must be executable headlessly via an equivalent JSON Timeline delta or CLI/API command.
   - The application must support batch rendering on headless Linux/Windows environments without requiring an active display server (X11/Wayland/DirectX swapchain).

5. **Local-First & Absolute Data Privacy:**
   - All media processing, timeline caches, and frame buffers remain 100% on the user's local machine.
   - No telemetry, analytics, or media uploads to external cloud services without explicit user configuration.

## 2. Technology Stack Standards

- **Frontend & UI:** TypeScript, Next.js (App Router), React, Tailwind CSS, Zustand, Lucide Icons.
- **Core Engine:** Rust (edition 2021+), WGPU (Cross-platform WebGPU graphics abstraction), WGSL shaders.
- **Media Transcoding:** FFmpeg, WebCodecs API, Native HW Decoders/Encoders.
- **Protocol & Extensibility:** Model Context Protocol (MCP) for AI Agent integration, JSON Timeline Specification.

