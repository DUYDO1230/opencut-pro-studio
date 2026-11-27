/**
 * Automated Video Timeline Generator
 * 
 * Generates an OpenCut Pro Timeline JSON project file with:
 * - Multi-track sequencing (Video, B-Roll, Subtitles, Background Music)
 * - After Effects-style Bezier Zoom / Ken Burns easing
 * - LightCraft-style Color Grading parameters
 */

export interface ScriptScene {
  text: string;
  mediaUrl: string;
  durationSeconds: number;
  zoomMotion?: "zoom_in" | "zoom_out" | "pan_left" | "static";
}

export interface AutomationStoryInput {
  title: string;
  resolution: { width: number; height: number }; // e.g. 1080x1920 (9:16 Shorts) or 1920x1080
  fps: number;
  colorGradePreset?: "TealAndOrange" | "CinematicWarm" | "VintageClean";
  scenes: ScriptScene[];
  bgMusicUrl?: string;
  bgMusicVolume?: number;
}

export function generateOpenCutTimeline(input: AutomationStoryInput) {
  let currentTime = 0;

  const videoTrackElements = [];
  const subtitleTrackElements = [];

  for (let i = 0; i < input.scenes.length; i++) {
    const scene = input.scenes[i];
    const startTime = currentTime;
    const endTime = currentTime + scene.durationSeconds;

    // Video Clip on Track 1
    videoTrackElements.push({
      id: `clip_${i + 1}`,
      type: "video",
      name: `Scene ${i + 1}`,
      source: scene.mediaUrl,
      time: {
        start: startTime,
        duration: scene.durationSeconds,
      },
      transform: {
        scale: scene.zoomMotion === "zoom_in" ? 1.0 : 1.15,
        position: { x: 0, y: 0 },
      },
      // Ported from EffectCraft: AE Bezier keyframing
      animations: scene.zoomMotion !== "static" ? [
        {
          property: "scale",
          keyframes: [
            {
              time: startTime,
              value: scene.zoomMotion === "zoom_in" ? 1.0 : 1.15,
              outEase: { speed: 0.0, influence: 33.333 }, // Easy Ease
            },
            {
              time: endTime,
              value: scene.zoomMotion === "zoom_in" ? 1.15 : 1.0,
              inEase: { speed: 0.0, influence: 33.333 },  // Easy Ease
            },
          ],
        },
      ] : [],
      // Ported from LightCraft: Color grading profile
      colorGrade: {
        preset: input.colorGradePreset ?? "CinematicWarm",
        exposure: 0.1,
        contrast: 1.05,
        temperature: input.colorGradePreset === "CinematicWarm" ? 25 : 0,
      },
    });

    // Subtitle on Track 2 (Alex Hormozi style captions)
    subtitleTrackElements.push({
      id: `sub_${i + 1}`,
      type: "caption",
      text: scene.text.toUpperCase(),
      time: {
        start: startTime,
        duration: scene.durationSeconds,
      },
      style: {
        fontFamily: "Inter",
        fontSize: 48,
        fontWeight: "900",
        color: "#FFFF00", // Yellow highlight
        stroke: { color: "#000000", width: 8 },
        alignment: "center",
        yPositionPercent: 75, // Lower third
        animation: "pop_bounce",
      },
    });

    currentTime = endTime;
  }

  const project = {
    version: "2.0.0-pro",
    name: input.title,
    canvas: {
      width: input.resolution.width,
      height: input.resolution.height,
      fps: input.fps,
      totalDuration: currentTime,
    },
    tracks: [
      {
        id: "track_subtitles",
        name: "Captions (Alex Hormozi Style)",
        type: "caption",
        elements: subtitleTrackElements,
      },
      {
        id: "track_video",
        name: "Main Visual Footage",
        type: "video",
        elements: videoTrackElements,
      },
      ...(input.bgMusicUrl ? [{
        id: "track_audio",
        name: "Background Music (Auto-ducked)",
        type: "audio",
        elements: [
          {
            id: "bgm_1",
            type: "audio",
            source: input.bgMusicUrl,
            time: { start: 0, duration: currentTime },
            volume: input.bgMusicVolume ?? 0.15,
          },
        ],
      }] : []),
    ],
  };

  return project;
}

