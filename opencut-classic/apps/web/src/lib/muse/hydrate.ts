import type { TProject } from "@/project/types";
import type { SerializedProject } from "@/services/storage/types";

export function isSerializedProject(value: unknown): value is SerializedProject {
	if (typeof value !== "object" || value === null) return false;
	return (
		"metadata" in value &&
		typeof value.metadata === "object" &&
		value.metadata !== null &&
		"scenes" in value &&
		Array.isArray(value.scenes) &&
		"settings" in value &&
		"currentSceneId" in value
	);
}

export function hydrateSerializedProject({
	serialized,
}: {
	serialized: SerializedProject;
}): TProject {
	return {
		...serialized,
		metadata: {
			...serialized.metadata,
			createdAt: new Date(serialized.metadata.createdAt),
			updatedAt: new Date(serialized.metadata.updatedAt),
		},
		scenes: serialized.scenes.map((scene) => ({
			...scene,
			createdAt: new Date(scene.createdAt),
			updatedAt: new Date(scene.updatedAt),
		})),
	};
}

export function hydrateMuseApiResponse({
	payload,
}: {
	payload: unknown;
}): TProject | null {
	if (typeof payload !== "object" || payload === null || !("project" in payload)) {
		return null;
	}
	if (!isSerializedProject(payload.project)) {
		return null;
	}
	return hydrateSerializedProject({ serialized: payload.project });
}
