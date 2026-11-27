import { processMuseCommand } from "./muse_gateway.ts";
import type { MuseCommandRequest } from "./muse_types.ts";

function runMuseBridgeTest() {
  console.log("=== Testing Muse AI -> OpenCut Gateway Bridge ===");

  const request: MuseCommandRequest = {
    action: "create_auto_edit",
    payload: {
      targetRatio: "9:16",
      colorPreset: "CinematicWarm",
      captionStyle: "HormoziYellow",
      bgMusicUrl: "https://example.com/assets/energetic_beat.mp3",
      video: {
        videoId: "muse_vid_99812",
        videoUrl: "https://cdn.muse.ai/sample_lecture.mp4",
        title: "How to Build AI Video Editors in 2026",
        duration: 120.0,
        transcript: [
          {
            text: "Welcome to the future of automated video creation.",
            start: 2.0,
            end: 5.5,
          },
          {
            text: "Muse AI analyzes the footage and generates smart highlights.",
            start: 12.0,
            end: 16.0,
          },
          {
            text: "OpenCut puts it all together on the timeline automatically.",
            start: 45.0,
            end: 49.5,
          },
        ],
      },
    },
  };

  const response = processMuseCommand(request);

  console.log("Response from Muse Gateway:");
  console.log(`- Success: ${response.success}`);
  console.log(`- Project ID: ${response.projectId}`);
  console.log(`- Editor URL: ${response.editorUrl}`);
  console.log(`- Total Duration: ${response.timelineSummary.totalDuration}s`);
  console.log(`- Smart Cuts Generated: ${response.timelineSummary.cutsCount}`);
  console.log(`- Captions Generated: ${response.timelineSummary.captionsCount}`);
  console.log(`- Resolution: ${response.timelineSummary.resolution.width}x${response.timelineSummary.resolution.height}`);

  if (!response.success || response.timelineSummary.cutsCount !== 3) {
    throw new Error("Muse Bridge test failed: incorrect cut count");
  }

  console.log("✅ Muse AI Bridge test passed 100%!");
}

runMuseBridgeTest();

