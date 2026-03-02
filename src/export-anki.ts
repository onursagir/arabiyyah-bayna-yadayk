import * as fs from "node:fs/promises";
import * as path from "node:path";
import { parseArgs } from "node:util";
import pc from "picocolors";

interface Noun {
	id: string;
	word: string;
	translation: string;
	singular: string;
	plural: string;
}

interface Verb {
	id: string;
	word: string;
	translation: string;
	past: string;
	present: string;
	order: string;
	masdar: string;
}

interface Particle {
	id: string;
	word: string;
	translation: string;
}

interface Dictionary {
	nouns?: Noun[];
	verbs?: Verb[];
	particles?: Particle[];
}

const SUPPORTED_EXTENSIONS = new Set([".json"]);

function escapeTsv(value: string | undefined): string {
	if (!value || value === "N/A") return "";
	// Replace tabs or newlines to prevent breaking the TSV structure
	return value.trim().replace(/\t/g, " ").replace(/\n/g, " ");
}

async function processJsonToTsv(inputPath: string): Promise<void> {
	const dirName = path.dirname(inputPath);
	const outputFilePath = path.join(dirName, "anki_deck.tsv");
	// Extract a tag from the directory path (e.g. data/1-1/ -> 1-1)
	const dirParts = dirName.split(path.sep);
	const tagBase = dirParts[dirParts.length - 1] || "vocabulary";
	const tags = `arabiyyah_chapter_${tagBase}`;

	console.log(
		`${pc.blue(`\n[START]`)} Processing JSON to TSV: ${pc.bold(inputPath)}`,
	);

	let jsonContent: string;
	try {
		jsonContent = await fs.readFile(inputPath, "utf-8");
	} catch (error) {
		console.error(`${pc.red(`\n[ERROR]`)} Failed to read ${inputPath}:`, error);
		return;
	}

	let dict: Dictionary;
	try {
		dict = JSON.parse(jsonContent);
	} catch (error) {
		console.error(
			`${pc.red(`\n[ERROR]`)} Failed to parse JSON in ${inputPath}:`,
			error,
		);
		return;
	}

	const rows: string[] = [];
	// We will generate 3 columns: Front, Back, Tags
	// This works smoothly with standard basic 2-sided flashcard templates.

	// Helper to format the Back side with commas and labels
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

		return validExtras
			.map((e) => `<b>${e.label}:</b> ${escapeTsv(e.value)}`)
			.join("<br>");
	};

	// 1. Process Nouns
	if (dict.nouns && Array.isArray(dict.nouns)) {
		for (const noun of dict.nouns) {
			const back = buildBack([
				{ label: "م", value: noun.singular },
				{ label: "ج", value: noun.plural },
			]);

			const row = [
				escapeTsv(noun.translation), // Front
				back, // Back
				tags, // Tags
			];
			rows.push(row.join("\t"));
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

			const row = [
				escapeTsv(verb.translation), // Front
				back, // Back
				tags, // Tags
			];
			rows.push(row.join("\t"));
		}
	}

	// 3. Process Particles
	if (dict.particles && Array.isArray(dict.particles)) {
		for (const pt of dict.particles) {
			const row = [
				escapeTsv(pt.translation), // Front
				escapeTsv(pt.word), // Back
				tags, // Tags
			];
			rows.push(row.join("\t"));
		}
	}

	if (rows.length === 0) {
		console.log(pc.yellow(`No vocabulary found in dictionary.`));
		return;
	}

	const tsvData = rows.join("\n");

	try {
		await fs.writeFile(outputFilePath, tsvData, "utf-8");
		console.log(
			pc.green(`[SUCCESS]`) +
				` Saved ${rows.length} terms to TSV: ${pc.bold(outputFilePath)}`,
		);
	} catch (error) {
		console.error(
			`${pc.red(`\n[ERROR]`)} Failed to write TSV to ${outputFilePath}:`,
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
		},
		strict: true,
		allowPositionals: true,
	});

	const inputPath = values.input;

	if (!inputPath) {
		console.error(
			`${pc.red("Usage:")} bun run export-anki.ts --input <file_or_directory>`,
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
				console.log(
					pc.yellow(`No JSON files found in directory: ${resolvedInputPath}`),
				);
				process.exit(0);
			}

			jsonFilesToProcess = jsonFiles.map((f) =>
				path.join(resolvedInputPath, f),
			);
			console.log(
				pc.cyan(`Found ${jsonFilesToProcess.length} JSON file(s) to process.`),
			);
		} else {
			console.error(
				`${pc.red("[ERROR]")} The input path is neither a file nor a directory: ${resolvedInputPath}`,
			);
			process.exit(1);
		}

		console.log(pc.magenta("\nStarting Anki TSV Generation..."));
		for (const fullPath of jsonFilesToProcess) {
			// We only want to process translation dictionaries, not the raw extracts
			if (
				!fullPath.includes("dictionary.json") &&
				!fullPath.includes("translated.json")
			) {
				console.log(
					pc.yellow(
						`Skipping ${fullPath} (does not look like a translation dictionary)`,
					),
				);
				continue;
			}
			await processJsonToTsv(fullPath);
		}

		console.log(
			pc.green(
				pc.bold(
					`\n✨ All done! TSV files created in their respective directories.\n`,
				),
			),
		);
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
