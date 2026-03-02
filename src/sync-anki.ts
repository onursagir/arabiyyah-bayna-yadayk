import * as fs from "node:fs/promises";
import * as path from "node:path";
import { parseArgs } from "node:util";
import pc from "picocolors";

const SUPPORTED_EXTENSIONS = new Set([".json"]);

async function ankiConnectInvoke<T = unknown>(
	action: string,
	version = 6,
	params = {},
): Promise<T> {
	try {
		const response = await fetch("http://127.0.0.1:8765", {
			method: "POST",
			headers: {
				// FIXED
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ action, version, params }),
		});
		const result = (await response.json()) as {
			error: string | null;
			result: unknown;
		};
		if (result.error) {
			throw new Error(result.error);
		}
		return result.result as T;
	} catch (error) {
		throw new Error(`Failed to invoke AnkiConnect API: ${error}`);
	}
}

async function processJsonToAnki(
	inputFilePath: string,
	deckName: string,
	modelName: string,
) {
	const fileContent = await fs.readFile(inputFilePath, "utf-8");
	const dict = JSON.parse(fileContent);

	// Determine dynamic suffix like "Book 1::Chapter 3"
	const parentDirName = path.basename(path.dirname(inputFilePath));
	const parts = parentDirName.split("-");
	let suffix = parentDirName;
	if (parts.length === 2 && parts[0] && parts[1]) {
		const bookNum = parts[0].padStart(2, "0");
		const chapNum = parts[1].padStart(2, "0");
		suffix = `Book ${bookNum}::Chapter ${chapNum}`;
	}

	// Build the final deck name using Anki's native nested subdeck syntax
	const finalDeckName = deckName.toLowerCase().includes("book")
		? deckName
		: `${deckName}::${suffix}`;

	const tags = ["Al-‘Arabiyyah_Bayna_Yadayk", suffix.replace(/ /g, "_")];

	const notes: Record<string, unknown>[] = [];

	const buildBack = (
		extras: { label: string; value: string | undefined }[],
	) => {
		const validExtras = extras.filter(
			(e) =>
				e.value &&
				e.value !== "N/A" &&
				e.value.trim() !== "" &&
				e.value !== "-",
		);

		return validExtras.map((e) => `<b>${e.label}:</b> ${e.value}`).join("<br>");
	};

	// 1. Process Nouns
	if (dict.nouns && Array.isArray(dict.nouns)) {
		for (const noun of dict.nouns) {
			const back = buildBack([
				{ label: "م", value: noun.singular },
				{ label: "ج", value: noun.plural },
			]);

			notes.push({
				deckName: finalDeckName,
				modelName: modelName,
				fields: {
					Front: noun.translation,
					Back: back,
				},
				tags: tags,
			});
		}
	}

	// 2. Process Verbs
	if (dict.verbs && Array.isArray(dict.verbs)) {
		for (const verb of dict.verbs) {
			const back = buildBack([
				{ label: "م", value: verb.past },
				{ label: "مضـ", value: verb.present },
				{ label: "أ", value: verb.order },
				{ label: "مصـ", value: verb.masdar },
			]);

			notes.push({
				deckName: finalDeckName,
				modelName: modelName,
				fields: {
					Front: verb.translation,
					Back: back,
				},
				tags: tags,
			});
		}
	}

	// 3. Process Particles
	if (dict.particles && Array.isArray(dict.particles)) {
		for (const pt of dict.particles) {
			notes.push({
				deckName: finalDeckName,
				modelName: modelName,
				fields: {
					Front: pt.translation,
					Back: pt.word,
				},
				tags: tags,
			});
		}
	}

	if (notes.length === 0) {
		console.log(pc.yellow(`No vocabulary found in dictionary.`));
		return;
	}

	try {
		// Ensure Deck Exists
		await ankiConnectInvoke("createDeck", 6, { deck: finalDeckName });

		// 1. Deduplicate internally first (Anki rejects entire batch if one internal dupe exists)
		const uniqueNotes: Record<string, unknown>[] = [];
		const seenFronts = new Set<string>();
		for (const note of notes) {
			const frontFieldValue = (note.fields as { Front: string }).Front;
			if (!seenFronts.has(frontFieldValue)) {
				seenFronts.add(frontFieldValue);
				uniqueNotes.push(note);
			}
		}
		const internalDuplicates = notes.length - uniqueNotes.length;

		// 2. Filter against existing cards in Anki safely
		const canAddResponses = await ankiConnectInvoke<boolean[]>(
			"canAddNotes",
			6,
			{ notes: uniqueNotes },
		);
		const validNotes = uniqueNotes.filter((_, index) => canAddResponses[index]);
		const existingDuplicates = uniqueNotes.length - validNotes.length;

		if (validNotes.length === 0) {
			console.log(
				pc.yellow(
					`All ${notes.length} vocab cards are already in Anki Deck '${pc.bold(finalDeckName)}' (skipped).`,
				),
			);
			return;
		}

		// Add Notes
		const results = await ankiConnectInvoke<number[]>("addNotes", 6, {
			notes: validNotes,
		});

		const successful = results.filter((r) => r !== null).length;
		const totalDuplicates =
			internalDuplicates +
			existingDuplicates +
			(validNotes.length - successful);

		console.log(
			pc.green(`[SUCCESS]`) +
				` Pushed ${successful} new cards to Anki Deck '${pc.bold(finalDeckName)}'. ` +
				(totalDuplicates > 0
					? pc.yellow(`(${totalDuplicates} duplicates skipped)`)
					: ""),
		);
	} catch (error) {
		console.error(
			`${pc.red(`\n[ERROR]`)} Failed to sync notes to Anki:`,
			error,
		);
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
			silent: {
				type: "boolean",
				short: "s",
				default: false,
			},
			deck: {
				type: "string",
				short: "d",
				default: "Arabiyyah",
			},
			model: {
				type: "string",
				short: "m",
				default: "Basic",
			},
		},
		strict: true,
		allowPositionals: true,
	});

	const inputPath = values.input;
	const isSilent = values.silent;
	const deckName = values.deck;
	const modelName = values.model;

	if (!inputPath) {
		console.error(
			`${pc.red("Usage:")} bun run src/sync-anki.ts --input <file_or_directory>`,
		);
		process.exit(1);
	}

	const resolvedInputPath = path.resolve(inputPath);

	try {
		const stats = await fs.stat(resolvedInputPath);
		let jsonFilesToProcess: string[] = [];

		if (stats.isFile()) {
			if (
				!SUPPORTED_EXTENSIONS.has(path.extname(resolvedInputPath).toLowerCase())
			) {
				console.error(
					`${pc.red("[ERROR]")} Unsupported file extension. Expected .json file.`,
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
				if (!isSilent) {
					console.log(
						pc.yellow(`No JSON files found in directory: ${resolvedInputPath}`),
					);
				}
				process.exit(0);
			}

			jsonFilesToProcess = jsonFiles.map((f) =>
				path.join(resolvedInputPath, f),
			);

			if (!isSilent) {
				console.log(
					pc.cyan(
						`Found ${jsonFilesToProcess.length} JSON file(s) to process.`,
					),
				);
			}
		} else {
			console.error(
				`${pc.red("[ERROR]")} The input path is neither a file nor a directory: ${resolvedInputPath}`,
			);
			process.exit(1);
		}

		if (!isSilent) console.log(pc.magenta("\nStarting Anki Sync..."));
		for (const fullPath of jsonFilesToProcess) {
			// We only want to process translation dictionaries, not the raw extracts
			if (
				!fullPath.includes("dictionary.json") &&
				!fullPath.includes("translated.json")
			) {
				if (!isSilent) {
					console.log(
						pc.yellow(
							`Skipping ${fullPath} (does not look like a translation dictionary)`,
						),
					);
				}
				continue;
			}
			if (!isSilent) console.log(`[START] Syncing JSON to Anki: ${fullPath}`);
			await processJsonToAnki(
				fullPath,
				deckName as string,
				modelName as string,
			);
		}

		if (!isSilent) {
			console.log(
				pc.green(
					pc.bold(
						`\n✨ All done! Notes pushed to Anki Desktop successfully.\n`,
					),
				),
			);
		}
	} catch (error: unknown) {
		if (
			error instanceof Error &&
			(error as NodeJS.ErrnoException).code === "ENOENT"
		) {
			console.error(
				`${pc.red("[ERROR]")} Input path does not exist: ${resolvedInputPath}`,
			);
		} else {
			console.error(
				`${pc.red("[ERROR]")} Unexpected error reading input:`,
				error,
			);
		}
		process.exit(1);
	}
}

main().catch(console.error);
