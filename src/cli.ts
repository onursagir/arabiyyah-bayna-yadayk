import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
	confirm,
	intro,
	isCancel,
	multiselect,
	outro,
	spinner,
	text,
} from "@clack/prompts";
import pc from "picocolors";

// Allowed operations to execute
const OPERATIONS = [
	{ value: "extract", label: "Extract (OCR from Images)" },
	{ value: "translate", label: "Translate (Arabic to English JSON)" },
	{ value: "export", label: "Export (JSON to Anki TSV)" },
	{ value: "sync", label: "Sync (Push directly to Anki Desktop)" },
] as const;

type Operation = (typeof OPERATIONS)[number]["value"];

// Find all datasets (subdirectories in the data/ folder)
async function getDatasets(): Promise<{ value: string; label: string }[]> {
	const dataDir = path.resolve(process.cwd(), "data");
	try {
		const items = await fs.readdir(dataDir, { withFileTypes: true });
		return items
			.filter((item) => item.isDirectory())
			.map((dir) => ({
				value: dir.name,
				label: dir.name,
			}))
			.sort((a, b) =>
				a.value.localeCompare(b.value, undefined, { numeric: true }),
			);
	} catch (error) {
		console.error(pc.red("Could not read the data directory."), error);
		return [];
	}
}

// Promisified exec for Bun or whatever runner is available
async function runAsyncCommand(cmd: string, args: string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn(cmd, args, { shell: true });
		let stdout = "";
		let stderr = "";

		child.stdout.on("data", (data) => {
			stdout += data.toString();
			// If not in json mode, stream to console
			if (
				!args.includes("-j") &&
				!args.includes("--json") &&
				!args.includes("-s") &&
				!args.includes("--silent")
			) {
				process.stdout.write(data);
			}
		});

		child.stderr.on("data", (data) => {
			stderr += data.toString();
			if (
				!args.includes("-j") &&
				!args.includes("--json") &&
				!args.includes("-s") &&
				!args.includes("--silent")
			) {
				process.stderr.write(data);
			}
		});

		child.on("close", (code) => {
			if (code === 0) resolve(stdout.trim());
			else reject(new Error(`Command exited with code ${code}\n${stderr}`));
		});
	});
}

async function main() {
	intro(pc.bgBlue(pc.white(" 🕌 Arabiyyah Automation CLI 🕌 ")));

	// Step 1: Get Datasets
	const datasets = await getDatasets();
	if (datasets.length === 0) {
		outro(pc.yellow("No datasets found in the data/ folder."));
		return;
	}

	// Step 2: Prompt user to select datasets
	const selectedDatasets = await multiselect({
		message:
			"Which datasets would you like to process? (Space to select, 'a' to select all)",
		options: datasets,
		required: true,
	});

	if (isCancel(selectedDatasets)) {
		outro("Operation cancelled.");
		process.exit(0);
	}

	// Step 3: Prompt user to select script operation
	const selectedOperations = await multiselect({
		message:
			"Which operations would you like to run? (Space to select, 'a' to select all)",
		options: [
			{
				value: "extract",
				label: "1. Extract (Image -> JSON)",
				hint: "src/extract.ts",
			},
			{
				value: "translate",
				label: "2. Translate (JSON -> JSON)",
				hint: "src/translate.ts",
			},
			{
				value: "export",
				label: "3. Export (JSON -> TSV)",
				hint: "src/export-anki.ts",
			},
			{
				value: "sync",
				label: "4. Sync (Push directly to Anki Desktop)",
				hint: "src/sync-anki.ts",
			},
		],
		required: true,
	});

	if (isCancel(selectedOperations)) {
		outro("Operation cancelled.");
		process.exit(0);
	}

	let ankiDeckName = "Al-Arabiyyah Bayna Yadayk";
	let ankiModelName = "Basic";

	if (selectedOperations.includes("sync")) {
		const deckPrompt = await text({
			message: "What Anki Deck do you want to sync to?",
			initialValue: "Al-Arabiyyah Bayna Yadayk",
		});
		if (isCancel(deckPrompt)) process.exit(0);
		ankiDeckName = deckPrompt as string;

		const modelPrompt = await text({
			message: "What Anki Note Type (Model) do you use?",
			initialValue: "Basic",
		});
		if (isCancel(modelPrompt)) process.exit(0);
		ankiModelName = modelPrompt as string;
	}

	const _s = spinner();

	// Step 4: Pre-flight estimates
	let needsConfirmation = false;

	let totalImagesExtract = 0;
	let totalExtractInputCost = 0;
	let totalExtractOutputCost = 0;

	let totalFilesTranslate = 0;
	let totalTranslateInputCost = 0;
	let totalTranslateOutputCost = 0;

	_s.start("Calculating combined cost estimations...");

	for (const operation of selectedOperations as Operation[]) {
		if (operation === "export" || operation === "sync") continue; // Export and Sync don't cost anything

		for (const dataset of selectedDatasets as string[]) {
			let scriptName = "";
			if (operation === "extract") scriptName = "src/extract.ts";
			if (operation === "translate") scriptName = "src/translate.ts";

			const targetPath = path.join("data", dataset);
			try {
				const output = await runAsyncCommand("bun", [
					"run",
					scriptName,
					"-i",
					targetPath,
					"-e",
					"-j",
				]);

				if (output) {
					try {
						const jsonMetrics = JSON.parse(output);
						if (operation === "extract") {
							totalImagesExtract += jsonMetrics.files;
							totalExtractInputCost += jsonMetrics.inputCost;
							totalExtractOutputCost += jsonMetrics.outputCost;
						} else if (operation === "translate") {
							totalFilesTranslate += jsonMetrics.files;
							totalTranslateInputCost += jsonMetrics.inputCost;
							totalTranslateOutputCost += jsonMetrics.outputCost;
						}
						needsConfirmation = true;
					} catch (_e) {
						// Not valid json, ignore
					}
				}
			} catch (_err) {
				// Ignore if folder has no valid files for this step
			}
		}
	}

	_s.stop("Cost estimation complete.");

	// Step 5: Global Confirmation
	if (needsConfirmation) {
		const totalExtractCost = totalExtractInputCost + totalExtractOutputCost;
		const totalTranslateCost =
			totalTranslateInputCost + totalTranslateOutputCost;
		const combinedCost = totalExtractCost + totalTranslateCost;

		console.log(`\n${pc.bold(pc.cyan("Global Cost Estimation"))}`);
		console.log(pc.dim("======================"));

		if (totalImagesExtract > 0) {
			console.log(pc.bold("\nExtract (Images -> JSON)"));
			console.log(`  Files to process: ${pc.yellow(totalImagesExtract)}`);
			console.log(
				`  Estimated Cost:   ${pc.red(`$${totalExtractCost.toFixed(5)} USD`)}`,
			);
		}

		if (totalFilesTranslate > 0) {
			console.log(pc.bold("\nTranslate (JSON -> JSON)"));
			console.log(`  Files to process: ${pc.yellow(totalFilesTranslate)}`);
			console.log(
				`  Estimated Cost:   ${pc.red(`$${totalTranslateCost.toFixed(5)} USD`)}`,
			);
		}

		console.log("\n----------------------");
		console.log(
			`${pc.bold("Total Estimated API Cost:")} ${pc.bold(pc.green(`$${combinedCost.toFixed(5)}`))} USD\n`,
		);

		const shouldProceed = await confirm({
			message:
				"Do you want to proceed with all operations? (This will incur the estimated API costs)",
		});
		if (isCancel(shouldProceed) || !shouldProceed) {
			outro(pc.red("Operation aborted."));
			process.exit(0);
		}
	}

	// Step 6: Execute sequentially
	console.log(""); // Empty line for spacing before the spinners

	for (const operation of selectedOperations as Operation[]) {
		const s = spinner();
		const capitalizedOperation =
			operation.charAt(0).toUpperCase() + operation.slice(1);
		s.start(`Starting ${operation} phase...`);

		let hasError = false;

		for (const dataset of selectedDatasets as string[]) {
			s.message(`${capitalizedOperation}ing ${dataset}...`);

			let scriptName = "";
			if (operation === "extract") scriptName = "src/extract.ts";
			if (operation === "translate") scriptName = "src/translate.ts";
			if (operation === "export") scriptName = "src/export-anki.ts";
			if (operation === "sync") scriptName = "src/sync-anki.ts";

			const targetPath = path.join("data", dataset);
			const args = ["run", scriptName, "-i", targetPath];
			if (operation !== "export" && operation !== "sync") args.push("-y");

			if (operation === "sync") {
				args.push("-d", ankiDeckName, "-m", ankiModelName);
			}

			// We pass a silent flag to prevent them from writing over the spinner
			args.push("-s");

			try {
				await runAsyncCommand("bun", args);
			} catch (_err) {
				hasError = true;
				s.stop(pc.red(`Failed during ${operation} phase on ${dataset}`));
				break;
			}
		}

		if (!hasError) {
			s.stop(`${capitalizedOperation} phase completed successfully.`);
		} else {
			outro(pc.red("Operations aborted due to an error."));
			process.exit(1);
		}
	}

	outro(pc.green("All completion tasks succeeded! 🎉"));
}

main().catch(console.error);
