import * as fs from "node:fs/promises";
import * as path from "node:path";
import { parseArgs } from "node:util";
import { GoogleGenAI } from "@google/genai";
import pc from "picocolors";

const ai = new GoogleGenAI({});

const SUPPORTED_EXTENSIONS = new Set([".json"]);

async function processJsonFile(
	inputPath: string,
	isEstimate: boolean = false,
): Promise<number> {
	const dirName = path.dirname(inputPath);
	const outputFilePath = path.join(dirName, "dictionary.json");

	if (!isEstimate)
		console.log(
			`${pc.blue(`\n[START]`)} Processing JSON: ${pc.bold(inputPath)}`,
		);

	let jsonContent: string;
	try {
		jsonContent = await fs.readFile(inputPath, "utf-8");
		// Basic validation to ensure it's a JSON array
		const parsed = JSON.parse(jsonContent);
		if (!Array.isArray(parsed)) throw new Error("Input is not a JSON array");
	} catch (error) {
		console.error(
			pc.red(`\n[ERROR]`) +
				` Failed to read or parse ${inputPath} as a JSON array:`,
			error,
		);
		return 0;
	}

	const prompt = `
You are an expert Arabic linguist.
I am providing you with a JSON array of Arabic vocabulary words.
Your task is to categorize every word into Nouns, Verbs, or Particles (Harf) and provide their grammatical properties and English translations.

CRITICAL INSTRUCTIONS:
1. Output strictly valid JSON. Do not include markdown blocks outside the JSON.
2. Every word from the input array MUST be included in the output.
3. Determine a unique 'id' for every word consisting of the root Arabic base word strictly WITHOUT any harakat (diacritics/vowel marks).
4. For Nouns: Include the id, word (with harakat), english translation, singular (with harakat), and plural (with harakat).
5. For Verbs: Include the id, word (with harakat), english translation as an infinitive (e.g. "To write"), past tense base (with harakat), present tense (with harakat), imperative/order (with harakat), and masdar (verbal noun with harakat).
6. For Particles: Include the id, word (with harakat), and english translation.

EXPECTED JSON SCHEMA:
{
  "nouns": [
    {
      "id": "مدرس",
      "word": "مُدَرِّسٌ",
      "translation": "Teacher (male)",
      "singular": "مُدَرِّسٌ",
      "plural": "مُدَرِّسُونَ"
    }
  ],
  "verbs": [
    {
      "id": "كتب",
      "word": "كَتَبَ",
      "translation": "To write",
      "past": "كَتَبَ" ,
      "present": "يَكْتُبُ",
      "order": "اُكْتُبْ",
      "masdar": "كِتَابَةٌ"
    }
  ],
  "particles": [
    {
      "id": "من",
      "word": "مِنْ",
      "translation": "From"
    }
  ]
}

Input JSON Array:
${jsonContent}
`;

	const reqConfig = {
		model: "gemini-3.1-pro-preview",
		contents: [
			{
				role: "user",
				parts: [{ text: prompt }],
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
				temperature: 0.1,
				responseMimeType: "application/json",
			},
		});

		const outputText = response.text || "";

		await fs.writeFile(outputFilePath, outputText, "utf-8");
		console.log(
			pc.green(`[SUCCESS]`) +
				` Saved translation to: ${pc.bold(outputFilePath)}`,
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
				` bun run translate.ts --input <file_or_directory> [--estimate]`,
		);
		process.exit(1);
	}

	const resolvedInputPath = path.resolve(inputPath);

	try {
		const stats = await fs.stat(resolvedInputPath);
		let totalTokens = 0;
		let jsonFilesToProcess: string[] = [];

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
			jsonFilesToProcess.push(resolvedInputPath);
		} else if (stats.isDirectory()) {
			const files = await fs.readdir(resolvedInputPath);
			const jsonFiles = files.filter((f) =>
				SUPPORTED_EXTENSIONS.has(path.extname(f).toLowerCase()),
			);

			if (jsonFiles.length === 0) {
				console.log(
					pc.yellow(
						`No supported JSON files found in directory: ${resolvedInputPath}`,
					),
				);
				process.exit(0);
			}

			jsonFilesToProcess = jsonFiles.map((f) =>
				path.join(resolvedInputPath, f),
			);
			if (!jsonOutput) {
				console.log(
					pc.cyan(
						`Found ${jsonFilesToProcess.length} JSON file(s) to process in directory.`,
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
			for (const fullPath of jsonFilesToProcess) {
				totalTokens += await processJsonFile(fullPath, true);
			}

			// gemini-1.5-pro / 3.1-pro approximate pricing for prompts < 128k: $1.25 per 1M tokens
			// Output tokens for structured JSON heavily depends on the length of the input word list.
			const INPUT_PRICE_PER_MILLION = 1.25;
			const OUTPUT_PRICE_PER_MILLION = 5.0;

			// We'll roughly estimate ~80 output tokens per word in the file. Since we don't know the exact
			// word count without reading every file in the main loop, we'll estimate roughly ~2000 output tokens per file
			// for standard Arabiyyah vocabulary lists to be safe.
			const assumedOutputTokens = 2000 * jsonFilesToProcess.length;

			const inputCost = (totalTokens / 1_000_000) * INPUT_PRICE_PER_MILLION;
			const outputCost =
				(assumedOutputTokens / 1_000_000) * OUTPUT_PRICE_PER_MILLION;
			const totalCost = inputCost + outputCost;

			if (isEstimate && jsonOutput) {
				console.log(
					JSON.stringify({
						files: jsonFilesToProcess.length,
						inputTokens: totalTokens,
						outputTokens: assumedOutputTokens,
						inputCost,
						outputCost,
						totalCost,
					}),
				);
				process.exit(0);
			}

			console.log(`\n${pc.bold(pc.cyan("Translation Cost Estimate"))}`);
			console.log(pc.dim("======================"));
			console.log(
				`  Model:                  ${pc.white("gemini-3.1-pro-preview")}`,
			);
			console.log(
				`  Files:                  ${pc.white(jsonFilesToProcess.length)}`,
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
				pc.yellow("Do you want to proceed with Translation generation?"),
			);
			if (!shouldProceed) {
				console.log(pc.red("Aborted by user."));
				process.exit(0);
			}
		}

		console.log(pc.magenta("\nStarting Translation Generation..."));
		for (const fullPath of jsonFilesToProcess) {
			await processJsonFile(fullPath, false);
		}

		console.log(
			pc.green(
				pc.bold(
					`\n✨ All done! Translations are saved in their respective directories.\n`,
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
