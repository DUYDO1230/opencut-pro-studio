export interface RenderCue {
	text: string;
	start: number;
	end: number;
}

export type CaptionMode = "block" | "karaoke";

function pad2({ val }: { val: number }): string {
	return String(val).padStart(2, "0");
}

function pad3({ val }: { val: number }): string {
	return String(val).padStart(3, "0");
}

function formatAssTimestamp({ seconds }: { seconds: number }): string {
	const clamped = Math.max(0, seconds);
	const hours = Math.floor(clamped / 3600);
	const mins = Math.floor((clamped % 3600) / 60);
	const secs = Math.floor(clamped % 60);
	const cs = Math.min(99, Math.round((clamped - Math.floor(clamped)) * 100));
	return `${hours}:${pad2({ val: mins })}:${pad2({ val: secs })}.${pad2({ val: cs })}`;
}

function formatSrtTimestamp({ seconds }: { seconds: number }): string {
	const clamped = Math.max(0, seconds);
	const hours = Math.floor(clamped / 3600);
	const mins = Math.floor((clamped % 3600) / 60);
	const secs = Math.floor(clamped % 60);
	const ms = Math.min(999, Math.round((clamped - Math.floor(clamped)) * 1000));
	return `${pad2({ val: hours })}:${pad2({ val: mins })}:${pad2({ val: secs })},${pad3({ val: ms })}`;
}

function parseSrtTimestamp({ timestamp }: { timestamp: string }): number | null {
	const match =
		/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(timestamp.trim());
	if (!match) return null;
	const hours = Number.parseInt(match[1], 10);
	const mins = Number.parseInt(match[2], 10);
	const secs = Number.parseInt(match[3], 10);
	const msRaw = match[4].padEnd(3, "0").slice(0, 3);
	const ms = Number.parseInt(msRaw, 10);
	return hours * 3600 + mins * 60 + secs + ms / 1000;
}

export function parseSrtToCues({
	srtContent,
}: {
	srtContent: string;
}): RenderCue[] {
	const blocks = srtContent
		.replaceAll("\r\n", "\n")
		.trim()
		.split(/\n{2,}/);
	const cues: RenderCue[] = [];

	for (const block of blocks) {
		const lines = block
			.split("\n")
			.map((l) => l.trim())
			.filter(Boolean);
		if (lines.length < 2) continue;

		const timeLineIndex = lines.findIndex((l) => l.includes("-->"));
		if (timeLineIndex === -1) continue;

		const [rawStart = "", rawEnd = ""] = lines[timeLineIndex].split("-->");
		const start = parseSrtTimestamp({ timestamp: rawStart });
		const end = parseSrtTimestamp({ timestamp: rawEnd });
		if (start === null || end === null || end <= start) continue;

		const text = lines.slice(timeLineIndex + 1).join(" ").trim();
		if (text) {
			cues.push({ text, start, end });
		}
	}

	return cues;
}

export function formatSrtFromCues({ cues }: { cues: RenderCue[] }): string {
	return cues
		.map((cue, index) => {
			const startTs = formatSrtTimestamp({ seconds: cue.start });
			const endTs = formatSrtTimestamp({
				seconds: Math.max(cue.start + 0.1, cue.end),
			});
			return `${index + 1}\n${startTs} --> ${endTs}\n${cue.text.trim()}`;
		})
		.join("\n\n");
}

function buildKaraokeDialogueText({
	text,
	durationSeconds,
}: {
	text: string;
	durationSeconds: number;
}): string {
	const words = text.split(/\s+/).filter(Boolean);
	if (words.length <= 1) return text;
	const totalCs = Math.max(20, Math.round(durationSeconds * 100));
	const baseCs = Math.max(8, Math.floor(totalCs / words.length));
	let remaining = totalCs;

	return words
		.map((word, idx) => {
			const chunk =
				idx === words.length - 1 ? Math.max(8, remaining) : baseCs;
			remaining = Math.max(0, remaining - chunk);
			return `{\\kf${chunk}}${word}`;
		})
		.join(" ");
}

export function buildAssSubtitles({
	cues,
	resolution,
	captionStyle = "HormoziYellow",
	captionMode = "block",
}: {
	cues: RenderCue[];
	resolution: { width: number; height: number };
	captionStyle?: string;
	captionMode?: CaptionMode | string;
}): string {
	const isHormozi = captionStyle !== "CleanWhite";
	// ASS color format is &HAABBGGRR (yellow = 0000FFFF, white = 00FFFFFF)
	const primaryColour = isHormozi ? "&H0000FFFF" : "&H00FFFFFF";
	const secondaryColour = isHormozi ? "&H00FFFFFF" : "&H00B0B0B0";
	const fontSize =
		resolution.height > resolution.width
			? 68
			: resolution.height === resolution.width
				? 56
				: 50;
	const marginV = resolution.height > resolution.width ? 260 : 90;

	const header = [
		"[Script Info]",
		"ScriptType: v4.00+",
		`PlayResX: ${resolution.width}`,
		`PlayResY: ${resolution.height}`,
		"WrapStyle: 0",
		"",
		"[V4+ Styles]",
		"Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
		`Style: Default,Arial,${fontSize},${primaryColour},${secondaryColour},&H00000000,&H99000000,-1,0,0,0,100,100,0,0,1,4,2,2,48,48,${marginV},1`,
		"",
		"[Events]",
		"Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
	];

	const lines = [...header];
	const useKaraoke = captionMode === "karaoke";

	for (const cue of cues) {
		const durationSeconds = Math.max(0.5, cue.end - cue.start);
		const startTs = formatAssTimestamp({ seconds: cue.start });
		const endTs = formatAssTimestamp({
			seconds: cue.start + durationSeconds,
		});
		const safeText = cue.text
			.trim()
			.toUpperCase()
			.replaceAll("\r\n", " ")
			.replaceAll("\n", " ")
			.replaceAll("{", "(")
			.replaceAll("}", ")");
		if (safeText) {
			const finalLine = useKaraoke
				? buildKaraokeDialogueText({ text: safeText, durationSeconds })
				: safeText;
			lines.push(
				`Dialogue: 0,${startTs},${endTs},Default,,0,0,0,,${finalLine}`,
			);
		}
	}

	return `${lines.join("\n")}\n`;
}
