import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { resolveVoiceAudioPath } from "@/lib/voice/voice-service";

export const runtime = "nodejs";

// eslint-disable-next-line opencut/prefer-object-params -- Next.js Route Handler signature requires (request, context)
export async function GET(
	_request: Request,
	context: { params: Promise<{ filename: string }> },
) {
	try {
		const { filename } = await context.params;
		const audioPath = resolveVoiceAudioPath({ filename });
		const buffer = await readFile(audioPath);

		return new NextResponse(buffer, {
			status: 200,
			headers: {
				"Content-Type": "audio/mpeg",
				"Content-Length": String(buffer.byteLength),
				"Cache-Control": "public, max-age=3600",
				"Access-Control-Allow-Origin": "*",
			},
		});
	} catch {
		return NextResponse.json(
			{ error: "Voice file not found or invalid filename" },
			{ status: 404 },
		);
	}
}
