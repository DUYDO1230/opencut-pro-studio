/**
 * Muse AI Bridge Gateway Engine
 * Translates Muse.ai Video Intelligence, Transcriptions & Scenes into OpenCut Pro Timeline Projects
 */

import type { MuseCommandRequest, MuseBridgeResponse, MuseTranscriptCue } from "./muse_types.ts";

export function processMuseCommand(request: MuseCommandRequest): MuseBridgeResponse {
  const video = request.payload.video;
  if (!video) {
    throw new Error("Missing video payload from Muse AI");
  }

  const ratio = request.payload.targetRatio ?? "9:16";
  const resolution =
    ratio === "9:16"
      ? { width: 1080, height: 1920 }
      : ratio === "16:9"
        ? { width: 1920, height: 1080 }
        : { width: 1080, height: 1080 };

  const projectId = `muse_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const colorPreset = request.payload.colorPreset ?? "CinematicWarm";
  const captionStyle = request.payload.captionStyle ?? "HormoziYellow";

  // 1. Select clips based on high importance scenes or transcript cues
  const selectedCues: MuseTranscriptCue[] = video.transcript ?? [
    { text: video.title, start: 0, end: Math.min(10, video.duration) },
  ];

  let currentTime = 0;
  const videoElements = [];
  const captionElements = [];

  for (let i = 0; i < selectedCues.length; i++) {
    const cue = selectedCues[i];
    const cueDuration = Math.max(1.0, cue.end - cue.start);
    const startOnTimeline = currentTime;
    const endOnTimeline = currentTime + cueDuration;

    // Video cut corresponding to the cue
    videoElements.push({
      id: `muse_clip_${i + 1}`,
      type: "video",
      name: `Clip ${i + 1} (${cue.text.slice(0, 20)}...)`,
      source: video.videoUrl,
      sourceTrim: {
        inPoint: cue.start,
        outPoint: cue.end,
      },
      time: {
        start: startOnTimeline,
        duration: cueDuration,
      },
      transform: {
        scale: i % 2 === 0 ? 1.05 : 1.15, // Alternating Ken Burns zoom
        position: { x: 0, y: 0 },
      },
      colorGrade: {
        preset: colorPreset,
        temperature: colorPreset === "CinematicWarm" ? 25 : 0,
      },
    });

    // Caption Element on Timeline
    captionElements.push({
      id: `muse_caption_${i + 1}`,
      type: "caption",
      text: cue.text.toUpperCase(),
      time: {
        start: startOnTimeline,
        duration: cueDuration,
      },
      style: {
        fontFamily: "Inter",
        fontSize: ratio === "9:16" ? 48 : 36,
        fontWeight: "900",
        color: captionStyle === "HormoziYellow" ? "#FFFF00" : "#FFFFFF",
        stroke: { color: "#000000", width: 6 },
        alignment: "center",
        yPositionPercent: 72,
        animation: "pop_scale",
      },
    });

    currentTime = endOnTimeline;
  }

  // Construct OpenCut Project
  const projectData = {
    version: "2.0.0-pro",
    id: projectId,
    name: `Muse AI: ${video.title}`,
    sourceService: "muse.ai",
    canvas: {
      width: resolution.width,
      height: resolution.height,
      fps: 30,
      totalDuration: currentTime,
    },
    tracks: [
      {
        id: "track_muse_captions",
        name: "Muse AI Auto Captions",
        type: "caption",
        elements: captionElements,
      },
      {
        id: "track_muse_video",
        name: "Muse AI Smart Cuts",
        type: "video",
        elements: videoElements,
      },
      ...(request.payload.bgMusicUrl
        ? [
            {
              id: "track_muse_bgm",
              name: "Background Music",
              type: "audio",
              elements: [
                {
                  id: "bgm_muse",
                  type: "audio",
                  source: request.payload.bgMusicUrl,
                  time: { start: 0, duration: currentTime },
                  volume: 0.15,
                },
              ],
            },
          ]
        : []),
    ],
  };

  return {
    success: true,
    projectId,
    editorUrl: `http://localhost:3000/editor/${projectId}`,
    timelineSummary: {
      totalDuration: currentTime,
      cutsCount: videoElements.length,
      captionsCount: captionElements.length,
      resolution,
    },
    projectData,
  };
}

