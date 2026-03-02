import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({});

async function main() {
	const models = await ai.models.list();
	for await (const model of models) {
		console.log(model.name);
	}
}

main().catch(console.error);
