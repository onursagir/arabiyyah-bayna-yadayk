import * as fs from "node:fs/promises";
import * as path from "node:path";
import { parseArgs } from "node:util";
import { GoogleGenAI } from "@google/genai";
import pc from "picocolors";

// Initialize the Gemini client
// It automatically picks up GEMINI_API_KEY from the environment
const ai = new GoogleGenAI({});

const SUPPORTED_EXTENSIONS = new Set([".jpeg", ".jpg", ".png", ".webp"]);

async function processImage(
	inputPath: string,
	isEstimate: boolean = false,
): Promise<number> {
	const dirName = path.dirname(inputPath);
	const ext = path.extname(inputPath);
	const outputFilePath = path.join(dirName, "extracted.json");

	if (!isEstimate)
		console.log(
			`${pc.blue(`\n[START]`)} Processing image: ${pc.bold(inputPath)}`,
		);

	let imageBuffer: Buffer;
	try {
		imageBuffer = await fs.readFile(inputPath);
	} catch (error) {
		console.error(`${pc.red(`\n[ERROR]`)} Failed to read ${inputPath}:`, error);
		return 0;
	}

	const prompt = `
You are an expert in Arabic linguistics and OCR.
I am providing you with an image of an Arabic vocabulary list from the book "Arabiyyah Bayna Yadayk".
Your task is to extract ONLY the Arabic text visible in the image.

CRITICAL INSTRUCTIONS:
1. You MUST include full and accurate harakat (diacritics/vowel marks) for every single Arabic word.
2. Output the result as a strictly valid JSON array of strings, where each string is a distinct Arabic vocabulary item found in the image.
3. Do not include English definitions, page numbers, or any markdown formatting outside the JSON array. Return raw JSON.

Example output format:
[
  "مُدَرِّسٌ",
  "طَالِبٌ",
  "طَبِيبَةٌ"
]
`;

	const reqConfig = {
		model: "gemini-3.1-pro-preview",
		contents: [
			{
				role: "user",
				parts: [
					{ text: prompt },
					{
						inlineData: {
							data: imageBuffer.toString("base64"),
							mimeType: `image/${ext.replace(".", "")}`,
						},
					},
				],
			},
		],
	};

	try {
		if (isEstimate) {
			const tokenRes = await ai.models.countTokens(reqConfig);
			return tokenRes.totalTokens || 0;
		}

		const response = await ai.models.generateContent({
			...reqConfig,
			config: {
				temperature: 0.1, // Low temperature for more deterministic OCR
				responseMimeType: "application/json",
			},
		});

		const outputText = response.text || "";

		// Save the output
		await fs.writeFile(outputFilePath, outputText, "utf-8");
		console.log(
			pc.green(`[SUCCESS]`) +
				` Saved extracted text to: ${pc.bold(outputFilePath)}`,
		);
		return 0;
	} catch (error) {
		console.error(
			`${pc.red(`\n[ERROR]`)} Gemini API call failed for ${inputPath}:`,
			error,
		);
		return 0;
	}
}

async function main() {
	const { values } = parseArgs({
		args: Bun.argv.slice(2),
		options: {
			input: {
				type: "string",
				short: "i",
			},
			estimate: {
				type: "boolean",
				short: "e",
				default: false,
			},
			yes: {
				type: "boolean",
				short: "y",
				default: false,
			},
			json: {
				type: "boolean",
				short: "j",
				default: false,
			},
			silent: {
				type: "boolean",
				short: "s",
				default: false,
			},
		},
		strict: true,
		allowPositionals: true,
	});

	const inputPath = values.input;
	const isEstimate = values.estimate;
	const autoApprove = values.yes;
	const jsonOutput = values.json;

	if (!inputPath) {
		console.error(
			pc.red("Usage:") +
				` bun run src/index.ts --input <file_or_directory> [--estimate]`,
		);
		process.exit(1);
	}

	const resolvedInputPath = path.resolve(inputPath);

	try {
		const stats = await fs.stat(resolvedInputPath);
		let totalTokens = 0;
		let imageFilesToProcess: string[] = [];

		if (stats.isFile()) {
			if (
				!SUPPORTED_EXTENSIONS.has(path.extname(resolvedInputPath).toLowerCase())
			) {
				console.error(
					pc.red(`[ERROR]`) +
						` Unsupported file extension. Supported extensions: ${pc.yellow(Array.from(SUPPORTED_EXTENSIONS).join(", "))}`,
				);
				process.exit(1);
			}
			imageFilesToProcess.push(resolvedInputPath);
		} else if (stats.isDirectory()) {
			const files = await fs.readdir(resolvedInputPath);
			const imageFiles = files.filter((f) =>
				SUPPORTED_EXTENSIONS.has(path.extname(f).toLowerCase()),
			);

			if (imageFiles.length === 0) {
				console.log(
					pc.yellow(
						`No supported images found in directory: ${resolvedInputPath}`,
					),
				);
				process.exit(0);
			}

			imageFilesToProcess = imageFiles.map((f) =>
				path.join(resolvedInputPath, f),
			);
			if (!jsonOutput) {
				console.log(
					pc.cyan(
						`Found ${imageFilesToProcess.length} image(s) to process in directory.`,
					),
				);
			}
		} else {
			console.error(
				pc.red(`[ERROR]`) +
					` The input path is neither a file nor a directory: ${resolvedInputPath}`,
			);
			process.exit(1);
		}

		if (!autoApprove) {
			if (!isEstimate || !jsonOutput) {
				console.log(pc.dim(`\nCalculating estimated cost...`));
			}
			for (const fullPath of imageFilesToProcess) {
				totalTokens += await processImage(fullPath, true);
			}

			// gemini-1.5-pro / 3.1-pro approximate pricing for prompts < 128k: $1.25 per 1M tokens
			// Output tokens usually $5.00 per 1M. We assume ~100 output tokens per image.
			const INPUT_PRICE_PER_MILLION = 1.25;
			const OUTPUT_PRICE_PER_MILLION = 5.0;
			const assumedOutputTokens = 100 * imageFilesToProcess.length;

			const inputCost = (totalTokens / 1_000_000) * INPUT_PRICE_PER_MILLION;
			const outputCost =
				(assumedOutputTokens / 1_000_000) * OUTPUT_PRICE_PER_MILLION;
			const totalCost = inputCost + outputCost;

			if (isEstimate && jsonOutput) {
				console.log(
					JSON.stringify({
						files: imageFilesToProcess.length,
						inputTokens: totalTokens,
						outputTokens: assumedOutputTokens,
						inputCost,
						outputCost,
						totalCost,
					}),
				);
				process.exit(0);
			}

			console.log(`\n${pc.bold(pc.cyan("Cost Estimation"))}`);
			console.log(pc.dim("======================"));
			console.log(
				`  Model:                  ${pc.white("gemini-3.1-pro-preview")}`,
			);
			console.log(
				`  Files:                  ${pc.white(imageFilesToProcess.length)}`,
			);
			console.log(`  Estimated Input Tokens: ${pc.cyan(totalTokens)}`);
			console.log(
				`  Assumed Output Tokens:  ${pc.cyan(`~${assumedOutputTokens}`)}`,
			);
			console.log(
				`  Estimated Cost:         ${pc.red(`$${totalCost.toFixed(5)} USD`)}\n`,
			);

			if (isEstimate) {
				process.exit(0);
			}

			const shouldProceed = confirm(
				pc.yellow("Do you want to proceed with OCR generation?"),
			);
			if (!shouldProceed) {
				console.log(pc.red("Aborted by user."));
				process.exit(0);
			}
		}

		console.log(pc.magenta("\nStarting OCR Generation..."));
		for (const fullPath of imageFilesToProcess) {
			await processImage(fullPath, false);
		}

		console.log(
			pc.green(
				pc.bold(
					`\n✨ All done! Extracts are saved in their respective directories.\n`,
				),
			),
		);
	} catch (error: unknown) {
		if (
			error instanceof Error &&
			(error as NodeJS.ErrnoException).code === "ENOENT"
		) {
			console.error(
				`${pc.red(`[ERROR]`)} Input path does not exist: ${resolvedInputPath}`,
			);
		} else {
			console.error(
				`${pc.red(`[ERROR]`)} Unexpected error reading input:`,
				error,
			);
		}
		process.exit(1);
	}
}

main().catch(console.error);
