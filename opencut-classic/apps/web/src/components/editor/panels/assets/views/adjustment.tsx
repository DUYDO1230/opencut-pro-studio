"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	ColorsIcon,
	SparklesIcon,
	SlidersHorizontalIcon,
	CheckmarkCircle02Icon,
	RotateLeft01Icon,
} from "@hugeicons/core-free-icons";
import { useEditor } from "@/editor/use-editor";
import { isVisualElement } from "@/timeline/element-utils";
import type { TimelineTrack, VisualElement } from "@/timeline";
import {
	DEFAULT_COLOR_GRADE,
	LUT_PRESETS,
	parseCubeLut,
	type ColorGradeParams,
	type LutPreset,
} from "@/effects/color-grade-filter";

interface GradingTarget {
	trackId: string;
	element: VisualElement;
}

export function AdjustmentView() {
	const editor = useEditor();
	const selectedRefs = useEditor((e) => e.selection.getSelectedElements());
	const activeScene = useEditor((e) => e.scenes.getActiveSceneOrNull());

	const targets: GradingTarget[] = useMemo(() => {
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
			return mainTrack.elements.map((element) => ({
				trackId: mainTrack.id,
				element,
			}));
		}

		return [];
	}, [activeScene, editor.timeline, selectedRefs]);

	const targetScopeKey = targets[0]?.element.id ?? "none";
	const primaryExistingEffect = useMemo(() => {
		const first = targets[0]?.element;
		return first?.effects?.find((ef) => ef.type === "color-grade") ?? null;
	}, [targets]);

	const cubeInputRef = useRef<HTMLInputElement | null>(null);

	const [draft, setDraft] = useState<{
		scopeKey: string;
		selectedLut: string;
		temperature: number;
		exposureTenths: number;
		contrast: number;
		saturation: number;
		tint: number;
		liftOffset: number;
		gammaValue: number;
		gainValue: number;
		lutCubeTitle: string;
		lutCubeText: string;
	} | null>(null);

	const activeDraft = draft && draft.scopeKey === targetScopeKey ? draft : null;

	const existingParams = primaryExistingEffect?.params;
	const temperature =
		activeDraft?.temperature ??
		(typeof existingParams?.temperature === "number"
			? existingParams.temperature
			: 20);
	const exposureTenths =
		activeDraft?.exposureTenths ??
		(typeof existingParams?.exposure === "number"
			? Math.round(existingParams.exposure * 10)
			: 0);
	const contrast =
		activeDraft?.contrast ??
		(typeof existingParams?.contrast === "number"
			? existingParams.contrast
			: 105);
	const saturation =
		activeDraft?.saturation ??
		(typeof existingParams?.saturation === "number"
			? existingParams.saturation
			: 110);
	const tint =
		activeDraft?.tint ??
		(typeof existingParams?.tint === "number" ? existingParams.tint : 0);
	const liftOffset =
		activeDraft?.liftOffset ??
		(typeof existingParams?.liftR === "number"
			? Math.round(existingParams.liftR * 100)
			: 0);
	const gammaValue =
		activeDraft?.gammaValue ??
		(typeof existingParams?.gammaR === "number"
			? Math.round(existingParams.gammaR * 100)
			: 100);
	const gainValue =
		activeDraft?.gainValue ??
		(typeof existingParams?.gainR === "number"
			? Math.round(existingParams.gainR * 100)
			: 100);
	const lutCubeTitle =
		activeDraft?.lutCubeTitle ??
		(typeof existingParams?.lutCubeTitle === "string"
			? existingParams.lutCubeTitle
			: "");
	const lutCubeText =
		activeDraft?.lutCubeText ??
		(typeof existingParams?.lutCubeText === "string"
			? existingParams.lutCubeText
			: "");
	const selectedLut = activeDraft?.selectedLut ?? "cinematic-warm";

	const syncGradeToTargets = ({
		grade,
		cubeTitle,
		cubeText,
		pushHistory = true,
	}: {
		grade: ColorGradeParams;
		cubeTitle?: string;
		cubeText?: string;
		pushHistory?: boolean;
	}): number => {
		if (targets.length === 0) {
			return 0;
		}

		for (const { trackId, element } of targets) {
			const existing = element.effects?.find(
				(ef) => ef.type === "color-grade",
			);
			const effectId =
				existing?.id ??
				editor.timeline.addClipEffect({
					trackId,
					elementId: element.id,
					effectType: "color-grade",
				});

			if (effectId) {
				editor.timeline.updateClipEffectParams({
					trackId,
					elementId: element.id,
					effectId,
					params: {
						temperature: grade.temperature,
						exposure: grade.exposure,
						contrast: grade.contrast,
						saturation: grade.saturation,
						tint: grade.tint ?? 0,
						liftR: grade.lift?.r ?? 0,
						liftG: grade.lift?.g ?? 0,
						liftB: grade.lift?.b ?? 0,
						gammaR: grade.gamma?.r ?? 1,
						gammaG: grade.gamma?.g ?? 1,
						gammaB: grade.gamma?.b ?? 1,
						gainR: grade.gain?.r ?? 1,
						gainG: grade.gain?.g ?? 1,
						gainB: grade.gain?.b ?? 1,
						lutCubeTitle: cubeTitle ?? lutCubeTitle,
						lutCubeText: cubeText ?? lutCubeText,
					},
					pushHistory,
				});
			}
		}

		return targets.length;
	};

	const updateDraftValues = (
		patch: Partial<Omit<NonNullable<typeof draft>, "scopeKey">>,
	) => {
		setDraft({
			scopeKey: targetScopeKey,
			selectedLut: patch.selectedLut ?? selectedLut,
			temperature: patch.temperature ?? temperature,
			exposureTenths: patch.exposureTenths ?? exposureTenths,
			contrast: patch.contrast ?? contrast,
			saturation: patch.saturation ?? saturation,
			tint: patch.tint ?? tint,
			liftOffset: patch.liftOffset ?? liftOffset,
			gammaValue: patch.gammaValue ?? gammaValue,
			gainValue: patch.gainValue ?? gainValue,
			lutCubeTitle: patch.lutCubeTitle ?? lutCubeTitle,
			lutCubeText: patch.lutCubeText ?? lutCubeText,
		});
	};

	const buildCurrentGrade = (
		overrides?: Partial<ColorGradeParams> & {
			liftOffsetOverride?: number;
			gammaValueOverride?: number;
			gainValueOverride?: number;
		},
	): ColorGradeParams => {
		const liftVal = (overrides?.liftOffsetOverride ?? liftOffset) / 100;
		const gammaVal = (overrides?.gammaValueOverride ?? gammaValue) / 100;
		const gainVal = (overrides?.gainValueOverride ?? gainValue) / 100;
		return {
			temperature: overrides?.temperature ?? temperature,
			exposure: overrides?.exposure ?? exposureTenths / 10,
			contrast: overrides?.contrast ?? contrast,
			saturation: overrides?.saturation ?? saturation,
			tint: overrides?.tint ?? tint,
			lift: overrides?.lift ?? { r: liftVal, g: liftVal, b: liftVal },
			gamma: overrides?.gamma ?? { r: gammaVal, g: gammaVal, b: gammaVal },
			gain: overrides?.gain ?? { r: gainVal, g: gainVal, b: gainVal },
		};
	};

	const handleCubeUpload = async (
		event: React.ChangeEvent<HTMLInputElement>,
	) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		try {
			const content = await file.text();
			const parsed = parseCubeLut({ cubeContent: content });
			const title = parsed.title || file.name.replace(/\.cube$/i, "");
			updateDraftValues({
				selectedLut: "custom-cube",
				lutCubeTitle: title,
				lutCubeText: content,
			});
			const count = syncGradeToTargets({
				grade: buildCurrentGrade(),
				cubeTitle: title,
				cubeText: content,
				pushHistory: true,
			});
			toast.success(
				count > 0
					? `Loaded .cube LUT "${title}" (${parsed.size}^3) onto ${count} clip(s)`
					: `Parsed .cube LUT "${title}" (${parsed.size}^3)`,
			);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Invalid .cube LUT file",
			);
		}
	};

	const handleApplyPreset = (preset: LutPreset) => {
		updateDraftValues({
			selectedLut: preset.id,
			temperature: preset.temperature,
			exposureTenths: Math.round(preset.exposure * 10),
			contrast: preset.contrast,
			saturation: preset.saturation,
		});

		const count = syncGradeToTargets({
			grade: buildCurrentGrade({
				temperature: preset.temperature,
				exposure: preset.exposure,
				contrast: preset.contrast,
				saturation: preset.saturation,
			}),
			pushHistory: true,
		});

		if (count > 0) {
			toast.success(`Applied 3D LUT "${preset.name}" to ${count} clip(s)`);
		} else {
			toast.info(
				`Preset "${preset.name}" ready — add a clip to the timeline to apply`,
			);
		}
	};

	const handleApplyToActiveTrack = () => {
		const count = syncGradeToTargets({
			grade: buildCurrentGrade(),
			pushHistory: true,
		});
		if (count > 0) {
			toast.success(`Applied LightCraft Color Grade to ${count} clip(s)!`);
		} else {
			toast.error("Add or select a video/image clip on the timeline first");
		}
	};

	const handleReset = () => {
		updateDraftValues({
			selectedLut: "",
			temperature: DEFAULT_COLOR_GRADE.temperature,
			exposureTenths: DEFAULT_COLOR_GRADE.exposure,
			contrast: DEFAULT_COLOR_GRADE.contrast,
			saturation: DEFAULT_COLOR_GRADE.saturation,
			tint: 0,
			liftOffset: 0,
			gammaValue: 100,
			gainValue: 100,
			lutCubeTitle: "",
			lutCubeText: "",
		});

		let removed = 0;
		for (const { trackId, element } of targets) {
			const existing = element.effects?.find(
				(ef) => ef.type === "color-grade",
			);
			if (existing) {
				editor.timeline.removeClipEffect({
					trackId,
					elementId: element.id,
					effectId: existing.id,
				});
				removed++;
			}
		}

		if (removed > 0) {
			toast.success("Reset color grading to original");
		}
	};

	const targetLabel =
		targets.length === 0
			? "No clips on timeline yet"
			: targets.length === 1
				? `Target: ${targets[0].element.name}`
				: `Target: ${targets.length} timeline clips`;

	return (
		<div className="flex h-full flex-col overflow-y-auto p-4 space-y-6 text-foreground">
			{/* Header */}
			<div className="space-y-1">
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<HugeiconsIcon icon={ColorsIcon} className="size-5 text-amber-500" />
						<h3 className="font-semibold text-sm">
							LightCraft Pro Color Studio
						</h3>
					</div>
					<button
						type="button"
						onClick={handleReset}
						title="Reset Color Grade"
						className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
					>
						<HugeiconsIcon icon={RotateLeft01Icon} className="size-3.5" />
						Reset
					</button>
				</div>
				<p className="text-xs text-muted-foreground">
					3D LUTs &amp; Color Wheels ported from Storytold LightCraft
				</p>
				<p className="text-[11px] font-mono text-amber-500/90 truncate">
					{targetLabel}
				</p>
			</div>

			{/* Preset Cards */}
			<div className="space-y-2">
				<p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
					Hollywood 3D LUT Presets
				</p>
				<div className="grid grid-cols-1 gap-2">
					{LUT_PRESETS.map((preset) => (
						<button
							type="button"
							key={preset.id}
							onClick={() => handleApplyPreset(preset)}
							className={`flex items-center gap-3 p-2.5 rounded-lg border text-left transition-all ${
								selectedLut === preset.id
									? "border-primary bg-accent/60 shadow-sm"
									: "border-border/60 hover:bg-accent/30 hover:border-border"
							}`}
						>
							<div
								className={`size-9 rounded-md bg-gradient-to-br ${preset.gradient} shadow-inner flex items-center justify-center text-white`}
							>
								{selectedLut === preset.id && (
									<HugeiconsIcon
										icon={CheckmarkCircle02Icon}
										className="size-4"
									/>
								)}
							</div>
							<div className="flex-1 min-w-0">
								<div className="text-xs font-medium leading-none">
									{preset.name}
								</div>
								<div className="text-[11px] text-muted-foreground truncate mt-1">
									{preset.desc}
								</div>
							</div>
						</button>
					))}
				</div>
			</div>

			{/* Basic Grading Sliders */}
			<div className="space-y-4 pt-2 border-t border-border/40">
				<p className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
					<HugeiconsIcon icon={SlidersHorizontalIcon} className="size-3.5" />
					Color Adjustments
				</p>

				{/* Temperature */}
				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-muted-foreground">Temperature (Kelvin)</span>
						<span className="font-mono text-[11px]">
							{temperature > 0 ? `+${temperature}` : temperature}
						</span>
					</div>
					<input
						type="range"
						min="-100"
						max="100"
						value={temperature}
						onChange={(e) => {
							const next = Number(e.target.value);
							updateDraftValues({ temperature: next });
							syncGradeToTargets({
								grade: buildCurrentGrade({ temperature: next }),
								pushHistory: false,
							});
						}}
						className="w-full accent-amber-500 h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
					/>
					<div className="flex justify-between text-[10px] text-muted-foreground">
						<span>Cool (Blue)</span>
						<span>Warm (Gold)</span>
					</div>
				</div>

				{/* Exposure */}
				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-muted-foreground">Exposure</span>
						<span className="font-mono text-[11px]">
							{exposureTenths >= 0
								? `+${exposureTenths / 10} EV`
								: `${exposureTenths / 10} EV`}
						</span>
					</div>
					<input
						type="range"
						min="-20"
						max="20"
						value={exposureTenths}
						onChange={(e) => {
							const next = Number(e.target.value);
							updateDraftValues({ exposureTenths: next });
							syncGradeToTargets({
								grade: buildCurrentGrade({ exposure: next / 10 }),
								pushHistory: false,
							});
						}}
						className="w-full accent-primary h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
					/>
				</div>

				{/* Contrast */}
				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-muted-foreground">Contrast</span>
						<span className="font-mono text-[11px]">{contrast}%</span>
					</div>
					<input
						type="range"
						min="50"
						max="150"
						value={contrast}
						onChange={(e) => {
							const next = Number(e.target.value);
							updateDraftValues({ contrast: next });
							syncGradeToTargets({
								grade: buildCurrentGrade({ contrast: next }),
								pushHistory: false,
							});
						}}
						className="w-full accent-primary h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
					/>
				</div>

				{/* Saturation */}
				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-muted-foreground">Saturation</span>
						<span className="font-mono text-[11px]">{saturation}%</span>
					</div>
					<input
						type="range"
						min="0"
						max="200"
						value={saturation}
						onChange={(e) => {
							const next = Number(e.target.value);
							updateDraftValues({ saturation: next });
							syncGradeToTargets({
								grade: buildCurrentGrade({ saturation: next }),
								pushHistory: false,
							});
						}}
						className="w-full accent-primary h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
					/>
				</div>

				{/* Tint */}
				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-muted-foreground">Tint (Green / Magenta)</span>
						<span className="font-mono text-[11px]">
							{tint > 0 ? `+${tint}` : tint}
						</span>
					</div>
					<input
						type="range"
						min="-100"
						max="100"
						value={tint}
						onChange={(e) => {
							const next = Number(e.target.value);
							updateDraftValues({ tint: next });
							syncGradeToTargets({
								grade: buildCurrentGrade({ tint: next }),
								pushHistory: false,
							});
						}}
						className="w-full accent-primary h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
					/>
				</div>
			</div>

			{/* LightCraft 3-Way Wheels & Custom .cube 3D LUT */}
			<div className="space-y-3 pt-2 border-t border-border/50">
				<div className="flex items-center justify-between gap-2">
					<p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
						3-Way Wheels &amp; .cube LUT
					</p>
					{lutCubeTitle && (
						<span className="text-[10px] font-mono text-amber-400 truncate max-w-[140px]">
							{lutCubeTitle}
						</span>
					)}
				</div>

				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-muted-foreground">Shadows (Lift)</span>
						<span className="font-mono text-[11px]">{liftOffset}</span>
					</div>
					<input
						type="range"
						min="-50"
						max="50"
						value={liftOffset}
						onChange={(e) => {
							const next = Number(e.target.value);
							updateDraftValues({ liftOffset: next });
							syncGradeToTargets({
								grade: buildCurrentGrade({ liftOffsetOverride: next }),
								pushHistory: false,
							});
						}}
						className="w-full accent-primary h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
					/>
				</div>

				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-muted-foreground">Midtones (Gamma)</span>
						<span className="font-mono text-[11px]">{gammaValue}%</span>
					</div>
					<input
						type="range"
						min="50"
						max="150"
						value={gammaValue}
						onChange={(e) => {
							const next = Number(e.target.value);
							updateDraftValues({ gammaValue: next });
							syncGradeToTargets({
								grade: buildCurrentGrade({ gammaValueOverride: next }),
								pushHistory: false,
							});
						}}
						className="w-full accent-primary h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
					/>
				</div>

				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-muted-foreground">Highlights (Gain)</span>
						<span className="font-mono text-[11px]">{gainValue}%</span>
					</div>
					<input
						type="range"
						min="50"
						max="150"
						value={gainValue}
						onChange={(e) => {
							const next = Number(e.target.value);
							updateDraftValues({ gainValue: next });
							syncGradeToTargets({
								grade: buildCurrentGrade({ gainValueOverride: next }),
								pushHistory: false,
							});
						}}
						className="w-full accent-primary h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer"
					/>
				</div>

				<div>
					<input
						ref={cubeInputRef}
						type="file"
						accept=".cube"
						onChange={handleCubeUpload}
						className="hidden"
					/>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => cubeInputRef.current?.click()}
						className="w-full text-xs"
					>
						Import Adobe .cube 3D LUT
					</Button>
				</div>
			</div>

			{/* Action Button */}
			<div className="pt-2">
				<Button
					onClick={handleApplyToActiveTrack}
					className="w-full gap-2 text-xs"
					size="sm"
				>
					<HugeiconsIcon icon={SparklesIcon} className="size-4" />
					Apply Grade to Video
				</Button>
			</div>
		</div>
	);
}
