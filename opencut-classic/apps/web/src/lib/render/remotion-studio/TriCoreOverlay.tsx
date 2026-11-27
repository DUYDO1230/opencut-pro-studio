import React from "react";
import {
	AbsoluteFill,
	interpolate,
	Sequence,
	spring,
	useCurrentFrame,
	useVideoConfig,
} from "remotion";
import { CameraMotionBlur, Trail } from "@remotion/motion-blur";
import { Circle, Rect, Star } from "@remotion/shapes";

export type TriCoreOverlayProps = {
	template: string;
	titleText: string;
	subtitleText: string;
	badgeText: string;
	accentColor: string;
	audioEnvelope: number[];
	durationInFrames: number;
	fps: number;
	width: number;
	height: number;
} & Record<string, unknown>;

function sampleEnergy({
	audioEnvelope,
	frame,
	total,
}: {
	audioEnvelope: number[];
	frame: number;
	total: number;
}): number {
	if (!audioEnvelope || audioEnvelope.length === 0) return 0.35;
	const norm = Math.max(0, Math.min(1, frame / Math.max(1, total - 1)));
	const idx = Math.min(
		audioEnvelope.length - 1,
		Math.max(0, Math.floor(norm * (audioEnvelope.length - 1))),
	);
	return audioEnvelope[idx] ?? 0.35;
}

const LuxuryCalloutScene: React.FC<TriCoreOverlayProps> = ({
	titleText,
	subtitleText,
	badgeText,
	accentColor,
	audioEnvelope,
}) => {
	const frame = useCurrentFrame();
	const { fps, durationInFrames, width } = useVideoConfig();

	const energy = sampleEnergy({ audioEnvelope, frame, total: durationInFrames });
	const enter = spring({
		frame,
		fps,
		config: { damping: 13, stiffness: 135, mass: 0.85 },
	});
	const exitFrames = Math.min(12, Math.max(4, Math.floor(durationInFrames * 0.18)));
	const exitOpacity = interpolate(
		frame,
		[Math.max(1, durationInFrames - exitFrames), durationInFrames - 1],
		[1, 0],
		{ extrapolateLeft: "clamp", extrapolateRight: "clamp" },
	);

	const translateY = interpolate(enter, [0, 1], [38, 0]);
	const scale = interpolate(enter, [0, 1], [0.86, 1]) + energy * 0.03;
	const lineProgress = interpolate(frame, [4, 22], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});
	const starRot = frame * 4;
	const titleSize = Math.round(Math.max(20, width * 0.05));

	return (
		<AbsoluteFill style={{ pointerEvents: "none", opacity: exitOpacity }}>
			<div
				style={{
					position: "absolute",
					left: "7%",
					right: "7%",
					bottom: "10%",
					transform: `translateY(${translateY}px) scale(${scale.toFixed(3)})`,
					padding: "16px 20px",
					borderRadius: 18,
					background: "rgba(10, 12, 18, 0.76)",
					border: `2px solid ${accentColor}`,
					boxShadow: `0 12px 34px rgba(0,0,0,0.55), 0 0 ${Math.round(12 + energy * 24)}px ${accentColor}88`,
					fontFamily: '"Segoe UI Emoji", "Segoe UI", Arial, sans-serif',
					color: "#fffbeb",
				}}
			>
				<div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
					<div style={{ transform: `rotate(${starRot}deg)`, display: "flex" }}>
						<Star
							points={5}
							innerRadius={6}
							outerRadius={13}
							fill={accentColor}
						/>
					</div>
					<span
						style={{
							fontSize: Math.round(titleSize * 0.56),
							fontWeight: 700,
							letterSpacing: "0.1em",
							color: accentColor,
							textTransform: "uppercase",
						}}
					>
						{badgeText || "SIGNATURE"}
					</span>
				</div>

				<div style={{ fontSize: titleSize, fontWeight: 800, lineHeight: 1.18 }}>
					{titleText}
				</div>

				{subtitleText ? (
					<div
						style={{
							marginTop: 5,
							fontSize: Math.round(titleSize * 0.62),
							color: "#e2e8f0",
						}}
					>
						{subtitleText}
					</div>
				) : null}

				<div
					style={{
						marginTop: 10,
						height: 3,
						width: `${Math.round(lineProgress * 100)}%`,
						borderRadius: 99,
						background: `linear-gradient(90deg, ${accentColor}, #fef08a, transparent)`,
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

const KineticWord: React.FC<{
	word: string;
	fontSize: number;
	accentColor: string;
	energy: number;
}> = ({ word, fontSize, accentColor, energy }) => {
	const frame = useCurrentFrame();
	const { fps } = useVideoConfig();
	const pop = spring({
		frame,
		fps,
		config: { damping: 11, stiffness: 180, mass: 0.7 },
	});
	const y = interpolate(pop, [0, 1], [28, 0]);
	const sc = interpolate(pop, [0, 1], [0.75, 1]) * (1 + energy * 0.06);
	return (
		<span
			style={{
				display: "inline-block",
				margin: "4px 6px",
				padding: "4px 12px",
				borderRadius: 10,
				background: "rgba(12, 12, 16, 0.74)",
				border: `1.5px solid ${accentColor}`,
				color: accentColor,
				fontSize,
				fontWeight: 800,
				fontFamily: '"Segoe UI Emoji", "Segoe UI", sans-serif',
				transform: `translateY(${y}px) scale(${sc.toFixed(3)})`,
				opacity: pop,
			}}
		>
			{word}
		</span>
	);
};

const KineticBeatWordsScene: React.FC<TriCoreOverlayProps> = ({
	titleText,
	accentColor,
	audioEnvelope,
}) => {
	const frame = useCurrentFrame();
	const { durationInFrames, width } = useVideoConfig();
	const words = (titleText || "OPEN CUT").split(/\s+/).filter(Boolean).slice(0, 8);
	const energy = sampleEnergy({ audioEnvelope, frame, total: durationInFrames });
	const fontSize = Math.round(Math.max(20, width * 0.048));
	const step = Math.max(2, Math.floor((durationInFrames * 0.45) / Math.max(1, words.length)));

	return (
		<AbsoluteFill style={{ pointerEvents: "none" }}>
			<div
				style={{
					position: "absolute",
					left: "6%",
					right: "6%",
					top: "12%",
					display: "flex",
					flexWrap: "wrap",
					justifyContent: "center",
				}}
			>
				{words.map((word, idx) => (
					<Sequence key={`${word}-${idx}`} from={idx * step} layout="none">
						<KineticWord
							word={word}
							fontSize={fontSize}
							accentColor={accentColor}
							energy={energy}
						/>
					</Sequence>
				))}
			</div>
		</AbsoluteFill>
	);
};

const AudioReactiveSpectrumScene: React.FC<TriCoreOverlayProps> = ({
	titleText,
	accentColor,
	audioEnvelope,
}) => {
	const frame = useCurrentFrame();
	const { durationInFrames, width, fps } = useVideoConfig();
	const energy = sampleEnergy({ audioEnvelope, frame, total: durationInFrames });
	const enter = spring({ frame, fps, config: { damping: 14, stiffness: 120 } });

	const barCount = 14;
	const barW = Math.max(6, Math.round((width * 0.56) / (barCount * 1.6)));
	const gap = Math.max(4, Math.round(barW * 0.55));

	return (
		<AbsoluteFill style={{ pointerEvents: "none", opacity: enter }}>
			<div
				style={{
					position: "absolute",
					left: "8%",
					right: "8%",
					bottom: "7%",
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					gap: 10,
				}}
			>
				{titleText ? (
					<div
						style={{
							padding: "6px 14px",
							borderRadius: 999,
							background: "rgba(10,12,18,0.72)",
							border: `1px solid ${accentColor}99`,
							color: "#fffbeb",
							fontSize: Math.round(Math.max(16, width * 0.036)),
							fontWeight: 700,
							fontFamily: '"Segoe UI Emoji", "Segoe UI", sans-serif',
						}}
					>
						{titleText}
					</div>
				) : null}
				<div
					style={{
						display: "flex",
						alignItems: "flex-end",
						justifyContent: "center",
						height: 64,
						gap,
					}}
				>
					{Array.from({ length: barCount }).map((_, idx) => {
						const wave = Math.abs(Math.sin(frame * 0.25 + idx * 0.7));
						const h = Math.round(10 + 50 * Math.min(1, energy * 0.8 + wave * 0.45));
						return (
							<Rect
								key={idx}
								width={barW}
								height={h}
								cornerRadius={Math.round(barW / 2)}
								fill={idx % 2 === 0 ? accentColor : "#fef08a"}
							/>
						);
					})}
				</div>
			</div>
		</AbsoluteFill>
	);
};

const BrandEndCardScene: React.FC<TriCoreOverlayProps> = ({
	titleText,
	subtitleText,
	badgeText,
	accentColor,
	audioEnvelope,
}) => {
	const frame = useCurrentFrame();
	const { fps, durationInFrames, width } = useVideoConfig();
	const energy = sampleEnergy({ audioEnvelope, frame, total: durationInFrames });
	const pop = spring({ frame, fps, config: { damping: 12, stiffness: 125 } });
	const size = Math.round(Math.max(24, width * 0.056));

	return (
		<AbsoluteFill
			style={{
				justifyContent: "center",
				alignItems: "center",
				pointerEvents: "none",
				opacity: pop,
			}}
		>
			<div
				style={{
					padding: "24px 28px",
					borderRadius: 22,
					background: "rgba(10, 12, 18, 0.82)",
					border: `2px solid ${accentColor}`,
					textAlign: "center",
					transform: `scale(${(0.9 + pop * 0.1 + energy * 0.03).toFixed(3)})`,
					fontFamily: '"Segoe UI Emoji", "Segoe UI", sans-serif',
					maxWidth: "84%",
				}}
			>
				<div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>
					<Circle radius={18} fill={accentColor} />
				</div>
				<div style={{ fontSize: Math.round(size * 0.5), color: accentColor, letterSpacing: "0.14em" }}>
					{badgeText || "CRAFTED STUDIO"}
				</div>
				<div style={{ fontSize: size, fontWeight: 800, color: "#fffbeb", marginTop: 6 }}>
					{titleText}
				</div>
				{subtitleText ? (
					<div style={{ fontSize: Math.round(size * 0.56), color: "#cbd5e1", marginTop: 6 }}>
						{subtitleText}
					</div>
				) : null}
			</div>
		</AbsoluteFill>
	);
};

export const TriCoreOverlay: React.FC<TriCoreOverlayProps> = (props) => {
	if (props.template === "kinetic-beat-words") {
		return (
			<Trail layers={3} lagInFrames={0.25} trailOpacity={0.3}>
				<KineticBeatWordsScene {...props} />
			</Trail>
		);
	}
	if (props.template === "audio-reactive-spectrum") {
		return <AudioReactiveSpectrumScene {...props} />;
	}
	if (props.template === "brand-end-card") {
		return (
			<CameraMotionBlur shutterAngle={140} samples={3}>
				<BrandEndCardScene {...props} />
			</CameraMotionBlur>
		);
	}
	return (
		<Trail layers={3} lagInFrames={0.22} trailOpacity={0.28}>
			<LuxuryCalloutScene {...props} />
		</Trail>
	);
};
