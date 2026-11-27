import React from "react";
import { Composition } from "remotion";
import { TriCoreOverlay, type TriCoreOverlayProps } from "./TriCoreOverlay";

const defaultProps: TriCoreOverlayProps = {
	template: "luxury-callout",
	titleText: "OPEN CUT STUDIO",
	subtitleText: "Artistic Cinema Engine",
	badgeText: "V4.0 CORE",
	accentColor: "#facc15",
	audioEnvelope: [],
	durationInFrames: 24,
	fps: 24,
	width: 720,
	height: 1280,
};

const TriCoreStageAdapter: React.FC<Record<string, unknown>> = (raw) => {
	const envelope = Array.isArray(raw.audioEnvelope)
		? raw.audioEnvelope.filter((n): n is number => typeof n === "number")
		: [];
	return (
		<TriCoreOverlay
			template={typeof raw.template === "string" ? raw.template : defaultProps.template}
			titleText={typeof raw.titleText === "string" ? raw.titleText : defaultProps.titleText}
			subtitleText={
				typeof raw.subtitleText === "string"
					? raw.subtitleText
					: defaultProps.subtitleText
			}
			badgeText={typeof raw.badgeText === "string" ? raw.badgeText : defaultProps.badgeText}
			accentColor={
				typeof raw.accentColor === "string" ? raw.accentColor : defaultProps.accentColor
			}
			audioEnvelope={envelope}
			durationInFrames={
				typeof raw.durationInFrames === "number"
					? raw.durationInFrames
					: defaultProps.durationInFrames
			}
			fps={typeof raw.fps === "number" ? raw.fps : defaultProps.fps}
			width={typeof raw.width === "number" ? raw.width : defaultProps.width}
			height={typeof raw.height === "number" ? raw.height : defaultProps.height}
		/>
	);
};

export const RemotionRoot: React.FC = () => {
	return (
		<Composition
			id="TriCoreOverlay"
			component={TriCoreStageAdapter}
			durationInFrames={defaultProps.durationInFrames}
			fps={defaultProps.fps}
			width={defaultProps.width}
			height={defaultProps.height}
			defaultProps={defaultProps}
			calculateMetadata={({ props }) => {
				const dFrames =
					typeof props.durationInFrames === "number"
						? props.durationInFrames
						: 24;
				const f = typeof props.fps === "number" ? props.fps : 24;
				const w = typeof props.width === "number" ? props.width : 720;
				const h = typeof props.height === "number" ? props.height : 1280;
				return {
					durationInFrames: Math.max(6, Math.round(dFrames)),
					fps: Math.max(8, Math.min(30, Math.round(f))),
					width: Math.max(160, Math.floor(w / 2) * 2),
					height: Math.max(160, Math.floor(h / 2) * 2),
				};
			}}
		/>
	);
};
