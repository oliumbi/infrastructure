import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compareOpenApiDocuments } from "./openapi-compat.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

function objectSpec(properties, required = []) {
	return { type: "object", properties, required };
}

function baseDocument() {
	return {
		openapi: "3.1.0",
		paths: {
			"/items": {
				get: {
					parameters: [{ name: "page", in: "query", schema: { type: "integer" } }],
					responses: {
						"200": {
							content: {
								"application/json": {
									schema: { $ref: "#/components/schemas/ItemPage" },
								},
							},
						},
					},
				},
				post: {
					requestBody: {
						required: true,
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ItemInput" },
							},
						},
					},
					responses: {
						"201": {
							content: {
								"application/json": {
									schema: { $ref: "#/components/schemas/Item" },
								},
							},
						},
					},
				},
			},
		},
		components: {
			schemas: {
				Item: objectSpec({
					id: { type: "string", format: "uuid" },
					name: { type: "string" },
					tags: { type: "array", items: { type: "string" } },
					state: { type: "string" },
					linked: { $ref: "#/components/schemas/Node" },
				}, ["id", "name"]),
				ItemInput: objectSpec({
					name: { type: "string" },
					note: { type: "string" },
				}, ["name"]),
				ItemPage: objectSpec({
					items: { type: "array", items: { $ref: "#/components/schemas/Item" } },
					nextPage: { type: "integer" },
				}),
				Node: objectSpec({
					name: { type: "string" },
					child: { $ref: "#/components/schemas/Node" },
				}),
			},
		},
	};
}

test("identical documents have no breaking changes", () => {
	assert.deepEqual(compareOpenApiDocuments(baseDocument(), baseDocument()), []);
});

test("the checked-in platform spec is structurally compatible with itself", () => {
	const spec = JSON.parse(
		readFileSync(
			path.resolve(here, "../../platform/openapi/openapi-v1.json"),
			"utf8",
		),
	);
	assert.deepEqual(compareOpenApiDocuments(spec, spec), []);
});

test("removing a path or operation is breaking", () => {
	const base = baseDocument();
	const removedPath = structuredClone(base);
	delete removedPath.paths["/items"];
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, removedPath)),
		/path removed/,
	);
	const removedOperation = structuredClone(base);
	delete removedOperation.paths["/items"].post;
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, removedOperation)),
		/operation removed/,
	);
});

test("removing a parameter or making one required is breaking", () => {
	const base = baseDocument();
	const removed = structuredClone(base);
	removed.paths["/items"].get.parameters = [];
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, removed)),
		/parameter removed/,
	);
	const required = structuredClone(base);
	required.paths["/items"].get.parameters[0].required = true;
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, required)),
		/parameter became required/,
	);
	const added = structuredClone(base);
	added.paths["/items"].get.parameters.push({
		name: "filter",
		in: "query",
		required: true,
		schema: { type: "string" },
	});
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, added)),
		/required parameter added/,
	);
});

test("request schema compatibility checks required fields, types, enums and constraints", () => {
	const base = baseDocument();
	const requiredAdded = structuredClone(base);
	requiredAdded.components.schemas.ItemInput.required.push("note");
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, requiredAdded)),
		/request property became required/,
	);

	const optionalAdded = structuredClone(base);
	optionalAdded.components.schemas.ItemInput.properties.extra = {
		type: "string",
	};
	assert.deepEqual(compareOpenApiDocuments(base, optionalAdded), []);

	const typeChanged = structuredClone(base);
	typeChanged.components.schemas.ItemInput.properties.name = {
		type: "integer",
	};
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, typeChanged)),
		/schema type changed/,
	);

	const enumBase = baseDocument();
	enumBase.components.schemas.ItemInput.properties.state = {
		type: "string",
		enum: ["a", "b"],
	};
	const enumRemoved = structuredClone(enumBase);
	enumRemoved.components.schemas.ItemInput.properties.state.enum = ["a"];
	assert.match(
		JSON.stringify(compareOpenApiDocuments(enumBase, enumRemoved)),
		/request enum value\(s\) removed/,
	);

	const maxLengthAdded = structuredClone(base);
	maxLengthAdded.components.schemas.ItemInput.properties.name.maxLength = 10;
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, maxLengthAdded)),
		/request maxLength restricted/,
	);
});

test("response schema compatibility checks removed properties, type changes and required fields", () => {
	const base = baseDocument();
	const propertyRemoved = structuredClone(base);
	delete propertyRemoved.components.schemas.Item.properties.name;
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, propertyRemoved)),
		/property removed/,
	);

	const optionalResponse = structuredClone(base);
	optionalResponse.components.schemas.Item.required = ["id"];
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, optionalResponse)),
		/required response property became optional/,
	);

	const responsePropertyAdded = structuredClone(base);
	responsePropertyAdded.components.schemas.Item.properties.extra = {
		type: "string",
	};
	assert.deepEqual(compareOpenApiDocuments(base, responsePropertyAdded), []);

	const formatChanged = structuredClone(base);
	formatChanged.components.schemas.Item.properties.id.format = "int64";
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, formatChanged)),
		/format changed/,
	);

	const arrayItemChanged = structuredClone(base);
	arrayItemChanged.components.schemas.Item.properties.tags.items = {
		type: "integer",
	};
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, arrayItemChanged)),
		/schema type changed/,
	);
});

test("response enum additions and request body requirements are breaking", () => {
	const enumBase = baseDocument();
	enumBase.components.schemas.Item.properties.state = {
		type: "string",
		enum: ["a", "b"],
	};
	const enumAdded = structuredClone(enumBase);
	enumAdded.components.schemas.Item.properties.state.enum = ["a", "b", "c"];
	assert.match(
		JSON.stringify(compareOpenApiDocuments(enumBase, enumAdded)),
		/response enum value\(s\) added/,
	);

	const optionalBody = baseDocument();
	optionalBody.paths["/items"].post.requestBody.required = false;
	const requiredBody = structuredClone(optionalBody);
	requiredBody.paths["/items"].post.requestBody.required = true;
	assert.match(
		JSON.stringify(compareOpenApiDocuments(optionalBody, requiredBody)),
		/request body became required/,
	);

	const removedBody = structuredClone(baseDocument());
	delete removedBody.paths["/items"].post.requestBody;
	assert.match(
		JSON.stringify(compareOpenApiDocuments(baseDocument(), removedBody)),
		/request body removed/,
	);
});

test("media type and response removal are breaking", () => {
	const base = baseDocument();
	const mediaRemoved = structuredClone(base);
	mediaRemoved.paths["/items"].get.responses["200"].content = {};
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, mediaRemoved)),
		/media type removed/,
	);
	const responseRemoved = structuredClone(base);
	delete responseRemoved.paths["/items"].get.responses["200"];
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, responseRemoved)),
		/response removed/,
	);
});

test("recursive schema refs terminate and report nested changes", () => {
	const base = baseDocument();
	const changed = structuredClone(base);
	changed.components.schemas.Node.properties.name = { type: "integer" };
	assert.match(
		JSON.stringify(compareOpenApiDocuments(base, changed)),
		/schema type changed/,
	);
});

test("new paths and optional additions are compatible", () => {
	const base = baseDocument();
	const extended = structuredClone(base);
	extended.paths["/other"] = {
		get: { responses: { "204": { description: "ok" } } },
	};
	extended.components.schemas.Item.properties.extra = { type: "string" };
	assert.deepEqual(compareOpenApiDocuments(base, extended), []);
});
