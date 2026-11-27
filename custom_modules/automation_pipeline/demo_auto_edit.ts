import { generateOpenCutTimeline, type AutomationStoryInput } from "./generate_timeline.ts";
import * as fs from "fs";
import * as path from "path";

function runAutomationDemo() {
  console.log("=== Running OpenCut Pro AI Automation Pipeline ===");

  const storyInput: AutomationStoryInput = {
    title: "AI Video Revolution 2026",
    resolution: { width: 1080, height: 1920 }, // 9:16 TikTok / Reels
    fps: 30,
    colorGradePreset: "CinematicWarm",
    bgMusicUrl: "https://example.com/assets/chill-beat.mp3",
    bgMusicVolume: 0.12,
    scenes: [
      {
        text: "CapCut charges you for basic features...",
        mediaUrl: "https://example.com/assets/clip_1.mp4",
        durationSeconds: 3.5,
        zoomMotion: "zoom_in",
      },
      {
        text: "So we combined OpenCut with Adobe-grade engines!",
        mediaUrl: "https://example.com/assets/clip_2.mp4",
        durationSeconds: 4.0,
        zoomMotion: "zoom_out",
      },
      {
        text: "100% Open-source, private, and fully automated.",
        mediaUrl: "https://example.com/assets/clip_3.mp4",
        durationSeconds: 3.5,
        zoomMotion: "zoom_in",
      },
    ],
  };

  const projectJSON = generateOpenCutTimeline(storyInput);
  const outPath = path.resolve("c:/capcut/custom_modules/automation_pipeline/generated_project.json");
  fs.writeFileSync(outPath, JSON.stringify(projectJSON, null, 2), "utf-8");

  console.log(`✅ Generated OpenCut Pro Timeline JSON saved to: ${outPath}`);
  console.log(`- Project: ${projectJSON.name}`);
  console.log(`- Canvas: ${projectJSON.canvas.width}x${projectJSON.canvas.height} @ ${projectJSON.canvas.fps}fps`);
  console.log(`- Total Duration: ${projectJSON.canvas.totalDuration}s`);
  console.log(`- Tracks: ${projectJSON.tracks.length} (Captions, Video with Bezier motion, Audio BGM)`);
}

runAutomationDemo();

