"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSoundsStore } from "@/sounds/sounds-store";
import type { SoundEffect } from "@/sounds/types";

interface VoiceOption {
	id: string;
	label: string;
}

const VOICE_OPTIONS: VoiceOption[] = [
	{ id: "vi-female", label: "Hoai My (VN Female)" },
	{ id: "vi-male", label: "Nam Minh (VN Male)" },
	{ id: "en-female", label: "Aria (EN Female)" },
	{ id: "en-male", label: "Guy (EN Male)" },
];

interface GeneratedVoiceClip {
	filename: string;
	audioUrl: string;
	voice: string;
	durationSeconds: number;
	scriptPreview: string;
}

function parseGeneratedClip({
	raw,
	scriptText,
}: {
	raw: unknown;
	scriptText: string;
}): GeneratedVoiceClip {
	if (typeof raw !== "object" || raw === null) {
		throw new Error("Invalid voice synthesis response");
	}
	const audioUrl =
		"audioUrl" in raw && typeof raw.audioUrl === "string" ? raw.audioUrl : "";
	const filename =
		"filename" in raw && typeof raw.filename === "string"
			? raw.filename
			: "voiceover.mp3";
	const voice =
		"voice" in raw && typeof raw.voice === "string" ? raw.voice : "vi-female";
	const durationSeconds =
		"durationSeconds" in raw && typeof raw.durationSeconds === "number"
			? raw.durationSeconds
			: 3;

	if (!audioUrl) {
		throw new Error("Missing audio URL from VoiceStudio");
	}

	return {
		filename,
		audioUrl,
		voice,
		durationSeconds,
		scriptPreview: scriptText.slice(0, 36),
	};
}

export function AiVoiceoverView() {
	const { addSoundToTimeline } = useSoundsStore();
	const [text, setText] = useState(
		"Hom nay chung ta cung kham pha OpenCut Pro Studio phien ban Big Update nhe!",
	);
	const [voice, setVoice] = useState("vi-female");
	const [ratePercent, setRatePercent] = useState(0);
	const [isGenerating, setIsGenerating] = useState(false);
	const [isAdding, setIsAdding] = useState(false);
	const [generatedClips, setGeneratedClips] = useState<GeneratedVoiceClip[]>(
		[],
	);

	const rateLabel = ratePercent >= 0 ? `+${ratePercent}%` : `${ratePercent}%`;

	const handleGenerate = async () => {
		const trimmed = text.trim();
		if (!trimmed) {
			toast.error("Please enter voiceover script text first");
			return;
		}

		setIsGenerating(true);
		try {
			const response = await fetch("/api/voice", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					text: trimmed,
					voice,
					rate: rateLabel,
				}),
			});

			const payload: unknown = await response.json();
			if (!response.ok) {
				const errMsg =
					typeof payload === "object" &&
					payload !== null &&
					"error" in payload &&
					typeof payload.error === "string"
						? payload.error
						: `Synthesis failed (${response.status})`;
				throw new Error(errMsg);
			}

			const clip = parseGeneratedClip({ raw: payload, scriptText: trimmed });
			setGeneratedClips((prev) => [clip, ...prev.slice(0, 9)]);
			toast.success(
				`Voiceover ready (${clip.durationSeconds.toFixed(1)}s, ${clip.voice})`,
			);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Voice synthesis error",
			);
		} finally {
			setIsGenerating(false);
		}
	};

	const handleInsertToTimeline = async ({
		clip,
	}: {
		clip: GeneratedVoiceClip;
	}) => {
		setIsAdding(true);
		try {
			const sound: SoundEffect = {
				id: Date.now(),
				name: `AI Voice: ${clip.scriptPreview}`,
				description: `VoiceStudio (${clip.voice})`,
				url: clip.audioUrl,
				previewUrl: clip.audioUrl,
				duration: clip.durationSeconds,
				filesize: 0,
				type: "mp3",
				channels: 1,
				bitrate: 128,
				bitdepth: 16,
				samplerate: 24000,
				username: "VoiceStudio AI",
				tags: ["voiceover", "ai"],
				license: "Generated",
				created: new Date().toISOString(),
				downloads: 0,
				rating: 5,
				ratingCount: 1,
			};
			const added = await addSoundToTimeline({ sound });
			if (added) {
				toast.success("Inserted AI Voiceover onto Audio Track!");
			}
		} finally {
			setIsAdding(false);
		}
	};

	return (
		<div className="flex h-full flex-col gap-4 overflow-y-auto pr-1 text-foreground">
			<div className="space-y-1">
				<h3 className="text-sm font-semibold">VoiceStudio Neural TTS</h3>
				<p className="text-muted-foreground text-xs">
					Generate Vietnamese / English voiceovers and drop directly onto your
					timeline audio track.
				</p>
			</div>

			<div className="space-y-2">
				<label
					htmlFor="voice-preset-select"
					className="text-muted-foreground block text-xs font-medium"
				>
					Neural Voice
				</label>
				<select
					id="voice-preset-select"
					value={voice}
					onChange={(e) => setVoice(e.target.value)}
					className="bg-background border-border w-full rounded-md border px-2.5 py-2 text-xs"
				>
					{VOICE_OPTIONS.map((option) => (
						<option key={option.id} value={option.id}>
							{option.label}
						</option>
					))}
				</select>
			</div>

			<div className="space-y-1.5">
				<div className="flex justify-between text-xs">
					<span className="text-muted-foreground">Speaking Speed</span>
					<span className="font-mono text-[11px]">{rateLabel}</span>
				</div>
				<input
					type="range"
					min="-30"
					max="40"
					step="5"
					value={ratePercent}
					onChange={(e) => setRatePercent(Number(e.target.value))}
					className="bg-secondary accent-primary h-1.5 w-full cursor-pointer appearance-none rounded-lg"
				/>
			</div>

			<div className="space-y-1.5">
				<label
					htmlFor="voice-script-input"
					className="text-muted-foreground block text-xs font-medium"
				>
					Voiceover Script
				</label>
				<textarea
					id="voice-script-input"
					rows={4}
					maxLength={2000}
					value={text}
					onChange={(e) => setText(e.target.value)}
					placeholder="Enter Vietnamese or English script..."
					className="bg-background border-border w-full rounded-md border p-2.5 text-xs focus:outline-none"
				/>
			</div>

			<Button
				type="button"
				size="sm"
				disabled={isGenerating}
				onClick={handleGenerate}
				className="w-full text-xs"
			>
				{isGenerating ? "Synthesizing Voice..." : "Generate AI Voiceover"}
			</Button>

			{generatedClips.length > 0 && (
				<div className="space-y-3 border-t border-border/50 pt-3">
					<p className="text-muted-foreground text-[11px] font-medium uppercase tracking-wider">
						Generated Clips
					</p>
					{generatedClips.map((clip) => (
						<div
							key={clip.filename}
							className="border-border/60 space-y-2 rounded-lg border p-2.5"
						>
							<div className="flex items-center justify-between gap-2 text-xs">
								<span className="truncate font-medium">
									{clip.scriptPreview}
								</span>
								<span className="text-muted-foreground shrink-0 font-mono text-[11px]">
									{clip.durationSeconds.toFixed(1)}s
								</span>
							</div>
							<audio controls src={clip.audioUrl} className="h-8 w-full">
								<track kind="captions" />
							</audio>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={isAdding}
								onClick={() => handleInsertToTimeline({ clip })}
								className="w-full text-xs"
							>
								Insert onto Audio Track
							</Button>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
