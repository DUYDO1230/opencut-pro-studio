"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	SparklesIcon,
	RotateLeft01Icon,
	CheckmarkCircle02Icon,
	Clock01Icon,
} from "@hugeicons/core-free-icons";
import { useEditor } from "@/editor/use-editor";
import { isVisualElement } from "@/timeline/element-utils";
import type { TimelineTrack, VisualElement } from "@/timeline";
import {
	TRANSITION_PRESETS,
	buildTransitionAnimations,
	clearTransitionAnimations,
	type TransitionPreset,
	type TransitionPresetId,
} from "@/transitions/presets";

interface TransitionTarget {
	trackId: string;
	element: VisualElement;
}

export function TransitionsView() {
	const editor = useEditor();
	const selectedRefs = useEditor((e) => e.selection.getSelectedElements());
	const activeScene = useEditor((e) => e.scenes.getActiveSceneOrNull());

	const [selectedPreset, setSelectedPreset] = useState<TransitionPresetId | null>(
		null,
	);
	const [durationSeconds, setDurationSeconds] = useState<number>(0.5);

	const targets: TransitionTarget[] = useMemo(() => {
		if (!activeScene) return [];

		if (selectedRefs.length > 0) {
			const pairs = editor.timeline.getElementsWithTracks({
				elements: selectedRefs,
			});
			const visualPairs = pairs.filter(
				(pair): pair is { track: TimelineTrack; element: VisualElement } =>
					isVisualElement(pair.element),
			);
			if (visualPairs.length > 0) {
				return visualPairs.map((pair) => ({
					trackId: pair.track.id,
					element: pair.element,
				}));
			}
		}

		const mainTrack = activeScene.tracks.main;
		if (mainTrack.elements.length > 0) {
			const playhead = editor.playback.getCurrentTime();
			const atPlayhead = mainTrack.elements.find(
				(el) =>
					playhead >= el.startTime && playhead < el.startTime + el.duration,
			);
			const chosen = atPlayhead ?? mainTrack.elements[0];
			return [{ trackId: mainTrack.id, element: chosen }];
		}

		return [];
	}, [activeScene, editor.playback, editor.timeline, selectedRefs]);

	const handleApplyTransition = (preset: TransitionPreset) => {
		setSelectedPreset(preset.id);

		if (targets.length === 0) {
			toast.error("Add or select a video/image clip on the timeline first");
			return;
		}

		const updates = targets.map(({ trackId, element }) => {
			const params = element.params ?? {};
			const baseOpacity =
				typeof params.opacity === "number" ? params.opacity : 1;
			const baseScaleX =
				typeof params["transform.scaleX"] === "number"
					? params["transform.scaleX"]
					: 1;
			const baseScaleY =
				typeof params["transform.scaleY"] === "number"
					? params["transform.scaleY"]
					: 1;
			const basePositionX =
				typeof params["transform.positionX"] === "number"
					? params["transform.positionX"]
					: 0;
			const basePositionY =
				typeof params["transform.positionY"] === "number"
					? params["transform.positionY"]
					: 0;

			const animations = buildTransitionAnimations({
				presetId: preset.id,
				clipDuration: element.duration,
				transitionDurationSeconds: durationSeconds,
				existing: element.animations,
				baseOpacity,
				baseScaleX,
				baseScaleY,
				basePositionX,
				basePositionY,
			});

			return {
				trackId,
				elementId: element.id,
				patch: { animations },
			};
		});

		editor.timeline.updateElements({ updates });
		toast.success(
			`Applied "${preset.name}" (${durationSeconds}s) to ${updates.length} clip(s)!`,
		);
	};

	const handleReset = () => {
		setSelectedPreset(null);
		if (targets.length === 0) return;

		const updates = targets.map(({ trackId, element }) => ({
			trackId,
			elementId: element.id,
			patch: {
				animations: clearTransitionAnimations({
					existing: element.animations,
				}),
			},
		}));

		editor.timeline.updateElements({ updates });
		toast.success("Cleared transition keyframes on selected clip(s)");
	};

	const targetLabel =
		targets.length === 0
			? "No clips on timeline yet"
			: targets.length === 1
				? `Target: ${targets[0].element.name}`
				: `Target: ${targets.length} selected clips`;

	return (
		<div className="flex h-full flex-col overflow-y-auto p-4 space-y-5 text-foreground">
			{/* Header */}
			<div className="space-y-1">
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<HugeiconsIcon
							icon={SparklesIcon}
							className="size-5 text-cyan-400"
						/>
						<h3 className="font-semibold text-sm">
							EffectCraft Bezier Transitions
						</h3>
					</div>
					<button
						type="button"
						onClick={handleReset}
						className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
					>
						<HugeiconsIcon icon={RotateLeft01Icon} className="size-3.5" />
						Clear
					</button>
				</div>
				<p className="text-xs text-muted-foreground">
					Non-linear After Effects keyframe curves synced directly to Timeline
				</p>
				<p className="text-[11px] font-mono text-cyan-400/90 truncate">
					{targetLabel}
				</p>
			</div>

			{/* Duration Control */}
			<div className="space-y-1.5 pb-2 border-b border-border/40">
				<div className="flex justify-between items-center text-xs">
					<span className="text-muted-foreground flex items-center gap-1.5">
						<HugeiconsIcon icon={Clock01Icon} className="size-3.5" />
						Transition Duration
					</span>
					<span className="font-mono text-[11px]">{durationSeconds}s</span>
				</div>
				<input
					type="range"
					min="0.2"
					max="2.0"
					step="0.1"
					value={durationSeconds}
					onChange={(e) => setDurationSeconds(Number(e.target.value))}
					className="w-full accent-cyan-400 h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
				/>
			</div>

			{/* Transition Presets */}
			<div className="space-y-2">
				<p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
					CapCut &amp; AE Motion Presets
				</p>
				<div className="grid grid-cols-1 gap-2">
					{TRANSITION_PRESETS.map((preset) => (
						<button
							type="button"
							key={preset.id}
							onClick={() => handleApplyTransition(preset)}
							className={`flex items-center gap-3 p-2.5 rounded-lg border text-left transition-all ${
								selectedPreset === preset.id
									? "border-primary bg-accent/60 shadow-sm"
									: "border-border/60 hover:bg-accent/30 hover:border-border"
							}`}
						>
							<div
								className={`size-9 shrink-0 rounded-md bg-gradient-to-br ${preset.gradient} shadow-inner flex items-center justify-center text-white text-[10px] font-bold`}
							>
								{selectedPreset === preset.id ? (
									<HugeiconsIcon
										icon={CheckmarkCircle02Icon}
										className="size-4"
									/>
								) : (
									preset.category
								)}
							</div>
							<div className="flex-1 min-w-0">
								<div className="flex items-center justify-between gap-2">
									<span className="text-xs font-medium leading-none truncate">
										{preset.name}
									</span>
									<span className="text-[10px] text-muted-foreground font-mono shrink-0">
										{preset.bezierName}
									</span>
								</div>
								<div className="text-[11px] text-muted-foreground truncate mt-1">
									{preset.desc}
								</div>
							</div>
						</button>
					))}
				</div>
			</div>
		</div>
	);
}
