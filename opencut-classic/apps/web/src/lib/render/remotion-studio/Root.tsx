import React from "react";
import { Composition } from "remotion";
import {
	EditorialBentoScene,
	EditorialCtaEndScene,
	type EditorialBentoSceneProps,
	type EditorialCtaEndSceneProps,
	type EditorialMetricItem,
} from "./HybridEditorialScenes";
import { TriCoreOverlay, type TriCoreOverlayProps } from "./TriCoreOverlay";

const defaultProps: TriCoreOverlayProps = {
	template: "luxury-callout",
	titleText: "OPEN CUT STUDIO",
	subtitleText: "Artistic Cinema Engine",
	badgeText: "V4.1 EDITORIAL",
	accentColor: "#C2A578",
	audioEnvelope: [],
	durationInFrames: 24,
	fps: 24,
	width: 720,
	height: 1280,
};

const defaultBentoProps: EditorialBentoSceneProps = {
	eyebrow: "01 / THE ATELIER CRAFT",
	title: "Chế Tác Chuẩn Xác",
	topRightTag: "3D CAD · MICROSCOPE",
	primaryLabel: "3D CAD · PRECISION STUDIO",
	primaryImage: "",
	secondaryLeftImage: "",
	secondaryRightImage: "",
	metrics: [
		{ value: "0.02mm", label: "Độ chính xác" },
		{ value: "18K / 24K", label: "Vàng nguyên chất" },
		{ value: "100%", label: "Hoàn thiện thủ công" },
	],
	durationInFrames: 150,
	fps: 30,
	width: 720,
	height: 1280,
};

const defaultCtaEndProps: EditorialCtaEndSceneProps = {
	ctaEyebrow: "04 / BESPOKE ORDER",
	ctaHeadline: "Từ ý tưởng đến tuyệt tác.",
	ctaWebImage: "",
	ctaWebUrl: "",
	ctaButtonText: "GỬI YÊU CẦU CHẾ TÁC →",
	endEyebrow: "NOW LIVE ONLINE",
	brandName: "BESPOKE ATELIER",
	websiteUrl: "",
	contactText: "",
	durationInFrames: 138,
	fps: 30,
	width: 720,
	height: 1280,
};

function readStr(raw: Record<string, unknown>, key: string, fallback: string): string {
	return typeof raw[key] === "string" ? (raw[key] as string) : fallback;
}

function readNum(raw: Record<string, unknown>, key: string, fallback: number): number {
	return typeof raw[key] === "number" && Number.isFinite(raw[key])
		? (raw[key] as number)
		: fallback;
}

const TriCoreStageAdapter: React.FC<Record<string, unknown>> = (raw) => {
	const envelope = Array.isArray(raw.audioEnvelope)
		? raw.audioEnvelope.filter((n): n is number => typeof n === "number")
		: [];
	return (
		<TriCoreOverlay
			template={readStr(raw, "template", defaultProps.template)}
			titleText={readStr(raw, "titleText", defaultProps.titleText)}
			subtitleText={readStr(raw, "subtitleText", defaultProps.subtitleText)}
			badgeText={readStr(raw, "badgeText", defaultProps.badgeText)}
			accentColor={readStr(raw, "accentColor", defaultProps.accentColor)}
			audioEnvelope={envelope}
			durationInFrames={readNum(raw, "durationInFrames", defaultProps.durationInFrames)}
			fps={readNum(raw, "fps", defaultProps.fps)}
			width={readNum(raw, "width", defaultProps.width)}
			height={readNum(raw, "height", defaultProps.height)}
		/>
	);
};

const EditorialBentoAdapter: React.FC<Record<string, unknown>> = (raw) => {
	const metricsRaw = Array.isArray(raw.metrics) ? raw.metrics : [];
	const metrics: EditorialMetricItem[] = [];
	for (const item of metricsRaw) {
		if (typeof item === "object" && item !== null) {
			const obj = item as Record<string, unknown>;
			if (typeof obj.value === "string" && typeof obj.label === "string") {
				metrics.push({ value: obj.value, label: obj.label });
			}
		}
	}
	return (
		<EditorialBentoScene
			eyebrow={readStr(raw, "eyebrow", defaultBentoProps.eyebrow)}
			title={readStr(raw, "title", defaultBentoProps.title)}
			topRightTag={readStr(raw, "topRightTag", defaultBentoProps.topRightTag)}
			primaryLabel={readStr(raw, "primaryLabel", defaultBentoProps.primaryLabel)}
			primaryImage={readStr(raw, "primaryImage", "")}
			secondaryLeftImage={readStr(raw, "secondaryLeftImage", "")}
			secondaryRightImage={readStr(raw, "secondaryRightImage", "")}
			metrics={metrics.length > 0 ? metrics : defaultBentoProps.metrics}
			durationInFrames={readNum(raw, "durationInFrames", defaultBentoProps.durationInFrames)}
			fps={readNum(raw, "fps", defaultBentoProps.fps)}
			width={readNum(raw, "width", defaultBentoProps.width)}
			height={readNum(raw, "height", defaultBentoProps.height)}
		/>
	);
};

const EditorialCtaEndAdapter: React.FC<Record<string, unknown>> = (raw) => (
	<EditorialCtaEndScene
		ctaEyebrow={readStr(raw, "ctaEyebrow", defaultCtaEndProps.ctaEyebrow)}
		ctaHeadline={readStr(raw, "ctaHeadline", defaultCtaEndProps.ctaHeadline)}
		ctaWebImage={readStr(raw, "ctaWebImage", "")}
		ctaWebUrl={readStr(raw, "ctaWebUrl", "")}
		ctaButtonText={readStr(raw, "ctaButtonText", defaultCtaEndProps.ctaButtonText)}
		endEyebrow={readStr(raw, "endEyebrow", defaultCtaEndProps.endEyebrow)}
		brandName={readStr(raw, "brandName", defaultCtaEndProps.brandName)}
		websiteUrl={readStr(raw, "websiteUrl", "")}
		contactText={readStr(raw, "contactText", "")}
		durationInFrames={readNum(raw, "durationInFrames", defaultCtaEndProps.durationInFrames)}
		fps={readNum(raw, "fps", defaultCtaEndProps.fps)}
		width={readNum(raw, "width", defaultCtaEndProps.width)}
		height={readNum(raw, "height", defaultCtaEndProps.height)}
	/>
);

function resolveDynamicMetadata({
	props,
	fallbackFrames,
	fallbackFps,
}: {
	props: Record<string, unknown>;
	fallbackFrames: number;
	fallbackFps: number;
}) {
	const dFrames = readNum(props, "durationInFrames", fallbackFrames);
	const f = readNum(props, "fps", fallbackFps);
	const w = readNum(props, "width", 720);
	const h = readNum(props, "height", 1280);
	return {
		durationInFrames: Math.max(6, Math.round(dFrames)),
		fps: Math.max(8, Math.min(30, Math.round(f))),
		width: Math.max(160, Math.floor(w / 2) * 2),
		height: Math.max(160, Math.floor(h / 2) * 2),
	};
}

export const RemotionRoot: React.FC = () => {
	return (
		<>
			<Composition
				id="TriCoreOverlay"
				component={TriCoreStageAdapter}
				durationInFrames={defaultProps.durationInFrames}
				fps={defaultProps.fps}
				width={defaultProps.width}
				height={defaultProps.height}
				defaultProps={defaultProps}
				calculateMetadata={({ props }) =>
					resolveDynamicMetadata({ props, fallbackFrames: 24, fallbackFps: 24 })
				}
			/>
			<Composition
				id="EditorialBentoScene"
				component={EditorialBentoAdapter}
				durationInFrames={defaultBentoProps.durationInFrames}
				fps={defaultBentoProps.fps}
				width={defaultBentoProps.width}
				height={defaultBentoProps.height}
				defaultProps={defaultBentoProps}
				calculateMetadata={({ props }) =>
					resolveDynamicMetadata({ props, fallbackFrames: 150, fallbackFps: 30 })
				}
			/>
			<Composition
				id="EditorialCtaEndScene"
				component={EditorialCtaEndAdapter}
				durationInFrames={defaultCtaEndProps.durationInFrames}
				fps={defaultCtaEndProps.fps}
				width={defaultCtaEndProps.width}
				height={defaultCtaEndProps.height}
				defaultProps={defaultCtaEndProps}
				calculateMetadata={({ props }) =>
					resolveDynamicMetadata({ props, fallbackFrames: 138, fallbackFps: 30 })
				}
			/>
		</>
	);
};
