import { NextResponse } from "next/server";
import { SUPPORTED_VOICES, synthesizeVoice } from "@/lib/voice/voice-service";

export const runtime = "nodejs";

function withCorsHeaders({ response }: { response: NextResponse }): NextResponse {
	response.headers.set("Access-Control-Allow-Origin", "*");
	response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
	response.headers.set(
		"Access-Control-Allow-Headers",
		"Content-Type, Authorization, x-api-key",
	);
	return response;
}

export async function OPTIONS() {
	return withCorsHeaders({
		response: new NextResponse(null, { status: 204 }),
	});
}

export async function GET() {
	return withCorsHeaders({
		response: NextResponse.json({
			service: "OpenCut VoiceStudio Bridge",
			voices: SUPPORTED_VOICES,
		}),
	});
}

export async function POST(request: Request) {
	try {
		const rawBody: unknown = await request.json();
		if (typeof rawBody !== "object" || rawBody === null) {
			return withCorsHeaders({
				response: NextResponse.json(
					{ error: "Invalid JSON body" },
					{ status: 400 },
				),
			});
		}

		const text =
			"text" in rawBody && typeof rawBody.text === "string"
				? rawBody.text
				: "";
		const voice =
			"voice" in rawBody && typeof rawBody.voice === "string"
				? rawBody.voice
				: "vi-female";
		const rate =
			"rate" in rawBody && typeof rawBody.rate === "string"
				? rawBody.rate
				: "+0%";

		if (!text.trim()) {
			return withCorsHeaders({
				response: NextResponse.json(
					{ error: "text is required" },
					{ status: 400 },
				),
			});
		}

		const result = await synthesizeVoice({ text, voice, rate });
		return withCorsHeaders({
			response: NextResponse.json(result),
		});
	} catch (error) {
		return withCorsHeaders({
			response: NextResponse.json(
				{
					error:
						error instanceof Error
							? error.message
							: "Voice synthesis failed",
				},
				{ status: 500 },
			),
		});
	}
}
