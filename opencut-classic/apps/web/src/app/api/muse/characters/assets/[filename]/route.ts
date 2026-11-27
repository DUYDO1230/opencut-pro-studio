import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { type NextRequest, NextResponse } from "next/server";
import { resolveCharacterAssetPath } from "@/lib/cartoon/character-store";

export const runtime = "nodejs";

function resolveAssetMimeType({ filename }: { filename: string }): string {
	const lower = filename.toLowerCase();
	if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
		return "image/jpeg";
	}
	if (lower.endsWith(".webp")) {
		return "image/webp";
	}
	if (lower.endsWith(".mp4")) {
		return "video/mp4";
	}
	if (lower.endsWith(".mov")) {
		return "video/quicktime";
	}
	if (lower.endsWith(".webm")) {
		return "video/webm";
	}
	if (lower.endsWith(".mp3")) {
		return "audio/mpeg";
	}
	if (lower.endsWith(".wav")) {
		return "audio/wav";
	}
	if (lower.endsWith(".aac")) {
		return "audio/aac";
	}
	return "image/png";
}

// Next.js App Router requires (request, context) positional signature for route handlers
// eslint-disable-next-line opencut/prefer-object-params
export async function GET(
	_request: NextRequest,
	context: { params: Promise<{ filename: string }> },
) {
	try {
		const { filename } = await context.params;
		const filePath = resolveCharacterAssetPath({ filename });
		if (!existsSync(filePath)) {
			return NextResponse.json(
				{ error: "Character asset not found" },
				{ status: 404 },
			);
		}
		const bytes = await readFile(filePath);
		return new NextResponse(bytes, {
			status: 200,
			headers: {
				"Content-Type": resolveAssetMimeType({ filename }),
				"Content-Length": String(bytes.byteLength),
				"Access-Control-Allow-Origin": "*",
				"Cache-Control": "public, max-age=3600",
			},
		});
	} catch (error) {
		return NextResponse.json(
			{
				error:
					error instanceof Error
						? error.message
						: "Invalid character asset request",
			},
			{ status: 400 },
		);
	}
}
