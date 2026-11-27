import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { resolveRenderOutputPath } from "@/lib/render/ffmpeg-renderer";

export const runtime = "nodejs";

// eslint-disable-next-line opencut/prefer-object-params -- Next.js Route Handler signature requires (request, context)
export async function GET(
	_request: Request,
	context: { params: Promise<{ filename: string }> },
) {
	try {
		const { filename } = await context.params;
		const mp4Path = resolveRenderOutputPath({ filename });
		const buffer = await readFile(mp4Path);

		return new NextResponse(buffer, {
			status: 200,
			headers: {
				"Content-Type": "video/mp4",
				"Content-Length": String(buffer.byteLength),
				"Content-Disposition": `inline; filename="${filename}"`,
				"Cache-Control": "public, max-age=3600",
				"Access-Control-Allow-Origin": "*",
			},
		});
	} catch {
		return NextResponse.json(
			{ error: "Rendered MP4 not found or invalid filename" },
			{ status: 404 },
		);
	}
}
