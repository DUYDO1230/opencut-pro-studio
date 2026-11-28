import React from "react";
import {
	AbsoluteFill,
	Img,
	interpolate,
	spring,
	useCurrentFrame,
	useVideoConfig,
} from "remotion";

const SANS = '"Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';
const SERIF = '"Times New Roman", Cambria, serif';

export interface EditorialMetricItem {
	value: string;
	label: string;
}

export type EditorialBentoSceneProps = {
	eyebrow: string;
	title: string;
	topRightTag: string;
	primaryLabel: string;
	primaryImage: string;
	secondaryLeftImage: string;
	secondaryRightImage: string;
	metrics: EditorialMetricItem[];
	durationInFrames: number;
	fps: number;
	width: number;
	height: number;
} & Record<string, unknown>;

function formatAnimatedMetric({
	raw,
	frame,
	startFrame,
	endFrame,
}: {
	raw: string;
	frame: number;
	startFrame: number;
	endFrame: number;
}): string {
	const trimmed = raw.trim();
	const pctMatch = /^(\d+)%$/.exec(trimmed);
	if (pctMatch) {
		const target = Number.parseInt(pctMatch[1], 10);
		const v = Math.round(
			interpolate(frame, [startFrame, endFrame], [0, target], {
				extrapolateLeft: "clamp",
				extrapolateRight: "clamp",
			}),
		);
		return `${v}%`;
	}
	const decMatch = /^(\d+\.\d+)([a-zA-Z+]*)$/.exec(trimmed);
	if (decMatch) {
		const target = Number.parseFloat(decMatch[1]);
		const decimals = (decMatch[1].split(".")[1] ?? "").length;
		const startVal = target < 1 ? target * 6 : 0;
		const v = interpolate(frame, [startFrame, endFrame], [startVal, target], {
			extrapolateLeft: "clamp",
			extrapolateRight: "clamp",
		});
		return `${v.toFixed(decimals)}${decMatch[2]}`;
	}
	return trimmed;
}

export const EditorialBentoScene: React.FC<EditorialBentoSceneProps> = ({
	eyebrow,
	title,
	topRightTag,
	primaryLabel,
	primaryImage,
	secondaryLeftImage,
	secondaryRightImage,
	metrics,
}) => {
	const frame = useCurrentFrame();
	const { fps, durationInFrames } = useVideoConfig();

	const head = spring({ frame, fps, config: { damping: 16, stiffness: 150 } });
	const b1 = spring({ frame: frame - 4, fps, config: { damping: 16, stiffness: 155 } });
	const b2 = spring({ frame: frame - 11, fps, config: { damping: 16, stiffness: 155 } });
	const b3 = spring({ frame: frame - 17, fps, config: { damping: 16, stiffness: 155 } });
	const stats = spring({ frame: frame - 24, fps, config: { damping: 16, stiffness: 145 } });

	const safeMetrics: EditorialMetricItem[] =
		metrics.length > 0
			? metrics.slice(0, 3)
			: [
					{ value: "0.02mm", label: "Độ chính xác" },
					{ value: "18K / 24K", label: "Vàng nguyên chất" },
					{ value: "100%", label: "Hoàn thiện thủ công" },
				];

	return (
		<AbsoluteFill
			style={{
				backgroundColor: "#0B0A09",
				backgroundImage:
					"radial-gradient(rgba(194,165,120,0.08) 1px, transparent 1px), radial-gradient(circle at 50% 18%, rgba(194,165,120,0.11), transparent 52%)",
				backgroundSize: "26px 26px, 100% 100%",
				padding: "62px 32px 54px",
				fontFamily: SANS,
				gap: 18,
			}}
		>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "flex-end",
					opacity: head,
					transform: `translateY(${interpolate(head, [0, 1], [18, 0])}px)`,
				}}
			>
				<div>
					<div
						style={{
							fontSize: 11,
							fontWeight: 600,
							letterSpacing: "0.3em",
							color: "#C2A578",
							marginBottom: 6,
						}}
					>
						{eyebrow || "01 / THE ATELIER CRAFT"}
					</div>
					<div
						style={{
							fontFamily: SERIF,
							fontSize: 34,
							color: "#F6F2EA",
							lineHeight: 1.08,
						}}
					>
						{title || "Chế Tác Chuẩn Xác"}
					</div>
				</div>
				<div
					style={{
						fontSize: 12,
						fontWeight: 600,
						color: "rgba(246,242,234,0.65)",
						letterSpacing: "0.14em",
					}}
				>
					{topRightTag || "3D CAD · CRAFT"}
				</div>
			</div>

			<div
				style={{
					height: 492,
					borderRadius: 20,
					overflow: "hidden",
					border: "1px solid rgba(194,165,120,0.28)",
					boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
					position: "relative",
					opacity: b1,
					transform: `translateY(${interpolate(b1, [0, 1], [34, 0])}px)`,
				}}
			>
				{primaryImage ? (
					<Img
						src={primaryImage}
						style={{
							width: "100%",
							height: "100%",
							objectFit: "cover",
							transform: `scale(${interpolate(frame, [0, durationInFrames], [1.07, 1.0])})`,
						}}
					/>
				) : null}
				{primaryLabel ? (
					<div
						style={{
							position: "absolute",
							left: 16,
							bottom: 16,
							padding: "7px 14px",
							borderRadius: 99,
							background: "rgba(11,10,9,0.78)",
							border: "1px solid rgba(194,165,120,0.35)",
							color: "#F6F2EA",
							fontSize: 12,
							fontWeight: 600,
							letterSpacing: "0.12em",
						}}
					>
						{primaryLabel}
					</div>
				) : null}
			</div>

			<div style={{ display: "flex", gap: 16, height: 392 }}>
				<div
					style={{
						flex: 1,
						borderRadius: 20,
						overflow: "hidden",
						border: "1px solid rgba(194,165,120,0.25)",
						opacity: b2,
						transform: `translateY(${interpolate(b2, [0, 1], [36, 0])}px)`,
					}}
				>
					{secondaryLeftImage ? (
						<Img
							src={secondaryLeftImage}
							style={{
								width: "100%",
								height: "100%",
								objectFit: "cover",
								transform: `scale(${interpolate(frame, [0, durationInFrames], [1.0, 1.09])})`,
							}}
						/>
					) : null}
				</div>
				<div
					style={{
						flex: 1,
						borderRadius: 20,
						overflow: "hidden",
						border: "1px solid rgba(194,165,120,0.25)",
						opacity: b3,
						transform: `translateY(${interpolate(b3, [0, 1], [36, 0])}px)`,
					}}
				>
					{secondaryRightImage ? (
						<Img
							src={secondaryRightImage}
							style={{
								width: "100%",
								height: "100%",
								objectFit: "cover",
								transform: `scale(${interpolate(frame, [0, durationInFrames], [1.09, 1.0])})`,
							}}
						/>
					) : null}
				</div>
			</div>

			<div
				style={{
					display: "flex",
					gap: 14,
					marginTop: "auto",
					opacity: stats,
					transform: `translateY(${interpolate(stats, [0, 1], [24, 0])}px)`,
				}}
			>
				{safeMetrics.map((m, idx) => (
					<div
						key={`${m.label}-${idx}`}
						style={{
							flex: 1,
							padding: "16px 12px",
							borderRadius: 16,
							background: "rgba(255,255,255,0.035)",
							border: "1px solid rgba(194,165,120,0.22)",
							textAlign: "center",
						}}
					>
						<div style={{ fontFamily: SERIF, fontSize: 28, fontWeight: 700, color: "#F6F2EA" }}>
							{formatAnimatedMetric({
								raw: m.value,
								frame,
								startFrame: 16 + idx * 3,
								endFrame: 56 + idx * 4,
							})}
						</div>
						<div style={{ fontSize: 12, color: "#C2A578", marginTop: 4, letterSpacing: "0.04em" }}>
							{m.label}
						</div>
					</div>
				))}
			</div>
		</AbsoluteFill>
	);
};

export type EditorialCtaEndSceneProps = {
	ctaEyebrow: string;
	ctaHeadline: string;
	ctaWebImage: string;
	ctaWebUrl: string;
	ctaButtonText: string;
	endEyebrow: string;
	brandName: string;
	websiteUrl: string;
	contactText: string;
	durationInFrames: number;
	fps: number;
	width: number;
	height: number;
} & Record<string, unknown>;

export const EditorialCtaEndScene: React.FC<EditorialCtaEndSceneProps> = ({
	ctaEyebrow,
	ctaHeadline,
	ctaWebImage,
	ctaWebUrl,
	ctaButtonText,
	endEyebrow,
	brandName,
	websiteUrl,
	contactText,
}) => {
	const frame = useCurrentFrame();
	const { fps, durationInFrames } = useVideoConfig();

	const cardIn = spring({ frame, fps, config: { damping: 16, stiffness: 140 } });
	const btnIn = spring({ frame: frame - 14, fps, config: { damping: 14, stiffness: 170 } });

	const pressStart = Math.round(durationInFrames * 0.29);
	const pressMid = pressStart + 6;
	const pressEnd = pressStart + 14;
	const pressScale =
		frame >= pressStart && frame <= pressEnd
			? interpolate(frame, [pressStart, pressMid, pressEnd], [1, 0.93, 1.02], {
					extrapolateLeft: "clamp",
					extrapolateRight: "clamp",
				})
			: 1;
	const rippleProgress = interpolate(frame, [pressMid - 2, pressEnd + 10], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});

	const endStart = Math.round(durationInFrames * 0.48);
	const endFade = interpolate(frame, [endStart, endStart + 16], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});
	const endSpring = spring({
		frame: frame - (endStart + 6),
		fps,
		config: { damping: 18, stiffness: 120 },
	});

	return (
		<AbsoluteFill style={{ backgroundColor: "#F5F1E8", fontFamily: SANS }}>
			<AbsoluteFill
				style={{
					padding: "84px 30px 76px",
					justifyContent: "space-between",
					opacity: 1 - endFade,
				}}
			>
				<div style={{ textAlign: "center" }}>
					<div
						style={{
							fontSize: 12,
							fontWeight: 600,
							letterSpacing: "0.32em",
							color: "#8C7350",
							marginBottom: 12,
						}}
					>
						{ctaEyebrow || "04 / BESPOKE ORDER"}
					</div>
					<div
						style={{
							fontFamily: SERIF,
							fontSize: 42,
							fontStyle: "italic",
							color: "#1A1815",
							lineHeight: 1.15,
						}}
					>
						{ctaHeadline || "Từ ý tưởng đến tuyệt tác."}
					</div>
				</div>

				<div
					style={{
						borderRadius: 18,
						overflow: "hidden",
						background: "#FFFFFF",
						border: "1px solid rgba(26,24,21,0.1)",
						boxShadow: "0 34px 76px rgba(24,19,12,0.15)",
						transform: `translateY(${interpolate(cardIn, [0, 1], [44, 0])}px) scale(${interpolate(cardIn, [0, 1], [0.95, 1])})`,
					}}
				>
					<div
						style={{
							height: 30,
							background: "#FAF8F5",
							borderBottom: "1px solid rgba(0,0,0,0.06)",
							display: "flex",
							alignItems: "center",
							padding: "0 14px",
							gap: 6,
						}}
					>
						<span style={{ width: 8, height: 8, borderRadius: 99, background: "#D6D1C7" }} />
						<span style={{ width: 8, height: 8, borderRadius: 99, background: "#D6D1C7" }} />
						<span style={{ width: 8, height: 8, borderRadius: 99, background: "#D6D1C7" }} />
						<span
							style={{
								margin: "0 auto",
								fontSize: 11,
								color: "#6B655D",
								background: "rgba(0,0,0,0.04)",
								padding: "2px 14px",
								borderRadius: 99,
							}}
						>
							{ctaWebUrl || websiteUrl || "bespoke-studio.app"}
						</span>
					</div>
					{ctaWebImage ? (
						<Img src={ctaWebImage} style={{ width: "100%", display: "block" }} />
					) : null}
				</div>

				<div style={{ display: "flex", justifyContent: "center", position: "relative" }}>
					{rippleProgress > 0 && rippleProgress < 1 ? (
						<div
							style={{
								position: "absolute",
								width: 310,
								height: 58,
								borderRadius: 99,
								border: "2px solid rgba(140,115,80,0.55)",
								transform: `scale(${interpolate(rippleProgress, [0, 1], [1, 1.28])})`,
								opacity: 1 - rippleProgress,
							}}
						/>
					) : null}
					<div
						style={{
							padding: "16px 36px",
							borderRadius: 99,
							background: "#161412",
							color: "#F6F2EA",
							fontSize: 16,
							fontWeight: 600,
							letterSpacing: "0.08em",
							boxShadow: "0 14px 36px rgba(22,20,18,0.22)",
							opacity: btnIn,
							transform: `translateY(${interpolate(btnIn, [0, 1], [22, 0])}px) scale(${pressScale})`,
						}}
					>
						{ctaButtonText || "GỬI YÊU CẦU CHẾ TÁC →"}
					</div>
				</div>
			</AbsoluteFill>

			<AbsoluteFill
				style={{
					backgroundColor: "#0B0A09",
					backgroundImage:
						"radial-gradient(circle at 50% 45%, rgba(194,165,120,0.12), transparent 58%)",
					justifyContent: "center",
					alignItems: "center",
					opacity: endFade,
				}}
			>
				<div
					style={{
						textAlign: "center",
						transform: `translateY(${interpolate(endSpring, [0, 1], [22, 0])}px)`,
					}}
				>
					<div
						style={{
							fontSize: 12,
							fontWeight: 600,
							letterSpacing: "0.38em",
							color: "#C2A578",
							marginBottom: 22,
						}}
					>
						{endEyebrow || "NOW LIVE ONLINE"}
					</div>
					<div
						style={{
							fontFamily: SERIF,
							fontSize: 50,
							letterSpacing: "0.15em",
							color: "#F6F2EA",
							padding: "0 24px",
						}}
					>
						{brandName || "BESPOKE ATELIER"}
					</div>
					<div
						style={{
							width: `${Math.round(interpolate(endSpring, [0, 1], [16, 104]))}px`,
							height: 1,
							background: "rgba(194,165,120,0.65)",
							margin: "28px auto",
						}}
					/>
					{websiteUrl ? (
						<div
							style={{
								display: "inline-block",
								padding: "12px 28px",
								borderRadius: 99,
								border: "1px solid rgba(194,165,120,0.35)",
								background: "rgba(255,255,255,0.04)",
								color: "#F6F2EA",
								fontSize: 22,
								letterSpacing: "0.06em",
							}}
						>
							{websiteUrl}
						</div>
					) : null}
					{contactText ? (
						<div
							style={{
								marginTop: 20,
								fontSize: 15,
								letterSpacing: "0.22em",
								color: "#C2A578",
							}}
						>
							{contactText}
						</div>
					) : null}
				</div>
			</AbsoluteFill>
		</AbsoluteFill>
	);
};
