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
import { Circle, Rect } from "@remotion/shapes";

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

	const translateY = interpolate(enter, [0, 1], [26, 0]);
	const lineProgress = interpolate(frame, [4, 24], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});
	const titleSize = Math.round(Math.max(24, width * 0.062));
	const champagne = accentColor && accentColor !== "#facc15" ? accentColor : "#C2A578";

	return (
		<AbsoluteFill style={{ pointerEvents: "none", opacity: exitOpacity }}>
			{/* Soft cinematic bottom gradient scrim — no hard yellow box or spinning star */}
			<div
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					bottom: 0,
					padding: "78px 42px 68px",
					background:
						"linear-gradient(180deg, rgba(8,7,6,0) 0%, rgba(8,7,6,0.58) 42%, rgba(8,7,6,0.92) 100%)",
					transform: `translateY(${translateY}px)`,
					fontFamily: '"Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif',
					color: "#F6F2EA",
				}}
			>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						gap: 10,
						marginBottom: 10,
					}}
				>
					<span
						style={{
							display: "inline-block",
							width: Math.round(22 + energy * 12),
							height: 1,
							background: champagne,
						}}
					/>
					<span
						style={{
							fontSize: Math.round(Math.max(11, titleSize * 0.28)),
							fontWeight: 600,
							letterSpacing: "0.32em",
							color: champagne,
							textTransform: "uppercase",
						}}
					>
						{badgeText || "BESPOKE ATELIER"}
					</span>
				</div>

				<div
					style={{
						fontFamily: '"Times New Roman", Cambria, serif',
						fontSize: titleSize,
						fontWeight: 400,
						letterSpacing: "0.08em",
						lineHeight: 1.12,
						color: "#F6F2EA",
					}}
				>
					{titleText}
				</div>

				<div
					style={{
						marginTop: 14,
						height: 1,
						width: `${Math.round(lineProgress * 68)}%`,
						background: `linear-gradient(90deg, ${champagne}, rgba(194,165,120,0.08))`,
					}}
				/>

				{subtitleText ? (
					<div
						style={{
							marginTop: 12,
							fontSize: Math.round(Math.max(13, titleSize * 0.34)),
							letterSpacing: "0.12em",
							color: "rgba(246,242,234,0.76)",
						}}
					>
						{subtitleText}
					</div>
				) : null}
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
	const pop = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
	const size = Math.round(Math.max(28, width * 0.068));
	const champagne = accentColor && accentColor !== "#facc15" ? accentColor : "#C2A578";

	return (
		<AbsoluteFill
			style={{
				justifyContent: "center",
				alignItems: "center",
				pointerEvents: "none",
				opacity: pop,
				background:
					"radial-gradient(circle at 50% 48%, rgba(11,10,9,0.88) 0%, rgba(11,10,9,0.68) 65%, rgba(11,10,9,0.35) 100%)",
			}}
		>
			<div
				style={{
					padding: "28px 32px",
					textAlign: "center",
					transform: `translateY(${interpolate(pop, [0, 1], [18, 0])}px)`,
					fontFamily: '"Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif',
					maxWidth: "88%",
				}}
			>
				<div style={{ display: "flex", justifyContent: "center", marginBottom: 14, opacity: 0.7 }}>
					<Circle radius={4} fill={champagne} />
				</div>
				<div
					style={{
						fontSize: Math.round(Math.max(11, size * 0.26)),
						color: champagne,
						letterSpacing: "0.34em",
						fontWeight: 600,
						textTransform: "uppercase",
					}}
				>
					{badgeText || "NOW LIVE ONLINE"}
				</div>
				<div
					style={{
						fontFamily: '"Times New Roman", Cambria, serif',
						fontSize: size,
						fontWeight: 400,
						letterSpacing: "0.14em",
						color: "#F6F2EA",
						marginTop: 14,
					}}
				>
					{titleText}
				</div>
				<div
					style={{
						width: `${Math.round(52 + pop * 48 + energy * 16)}px`,
						height: 1,
						background: champagne,
						margin: "20px auto",
						opacity: 0.72,
					}}
				/>
				{subtitleText ? (
					<div
						style={{
							display: "inline-block",
							padding: "8px 22px",
							borderRadius: 99,
							border: `1px solid ${champagne}66`,
							background: "rgba(255,255,255,0.04)",
							fontSize: Math.round(Math.max(14, size * 0.38)),
							color: "#F6F2EA",
							letterSpacing: "0.08em",
						}}
					>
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
