/**
 * Muse AI Bridge Gateway: Types & Data Models
 * Supporting https://muse.ai/ Video Intelligence & AI Editing
 */

export interface MuseTranscriptCue {
  text: string;
  start: number; // in seconds
  end: number;   // in seconds
  speaker?: string;
}

export interface MuseSceneSummary {
  sceneId: string;
  title: string;
  startTime: number;
  endTime: number;
  importance: "high" | "medium" | "low";
  tags?: string[];
}

export interface MuseVideoPayload {
  videoId: string;
  videoUrl: string;
  title: string;
  duration: number; // in seconds
  resolution?: { width: number; height: number };
  transcript?: MuseTranscriptCue[];
  scenes?: MuseSceneSummary[];
}

export type MuseActionType =
  | "create_auto_edit"
  | "add_captions"
  | "cut_silence"
  | "apply_color_grade"
  | "render_export";

export interface MuseCommandRequest {
  action: MuseActionType;
  payload: {
    video?: MuseVideoPayload;
    targetRatio?: "16:9" | "9:16" | "1:1";
    colorPreset?: "CinematicWarm" | "TealAndOrange" | "VintageClean";
    captionStyle?: "HormoziYellow" | "CleanWhite" | "SubtitleBox";
    bgMusicUrl?: string;
  };
}

export interface MuseBridgeResponse {
  success: boolean;
  projectId: string;
  editorUrl: string;
  timelineSummary: {
    totalDuration: number;
    cutsCount: number;
    captionsCount: number;
    resolution: { width: number; height: number };
  };
  projectData: Record<string, unknown>;
}

