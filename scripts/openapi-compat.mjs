#!/usr/bin/env node
/**
 * Structural breaking-change check for the platform OpenAPI contract.
 *
 * Compares the working spec against a base revision (git ref or JSON file).
 * The default base is `origin/main` in the platform checkout (falling back to
 * `HEAD` when no remote-tracking ref exists); CI can pass an explicit base
 * revision or set OPENAPI_BASE_REF. Exit code 0 when no breaking change is
 * found, 1 when breaking changes are listed, 2 for usage/IO errors.
 *
 * Zero dependencies: intentionally covers the OpenAPI 3.1 subset used by this
 * workspace (paths/operations, parameters, request bodies, responses, local
 * schema refs, objects, arrays, required properties, types, formats, enums,
 * constraints) and keeps unrecognised additions additive.
 *
 * Usage:
 *   node scripts/openapi-compat.mjs [--repo <platform-dir>] [--base <ref|file>]
 *     [--current <spec-file>]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const METHODS = [
	"get",
	"put",
	"post",
	"delete",
	"options",
	"head",
	"patch",
	"trace",
];

function resolvePointer(doc, ref) {
	if (typeof ref !== "string" || !ref.startsWith("#/")) return undefined;
	let current = doc;
	for (const part of ref
		.slice(2)
		.split("/")
		.map((value) => value.replaceAll("~1", "/").replaceAll("~0", "~"))) {
		if (current === null || typeof current !== "object") return undefined;
		current = current[part];
	}
	return current;
}

function deref(value, doc) {
	let current = value;
	let ref = null;
	const seen = new Set();
	while (
		current &&
		typeof current === "object" &&
		typeof current.$ref === "string"
	) {
		if (seen.has(current.$ref)) return { value: current, ref, cycle: true };
		seen.add(current.$ref);
		const target = resolvePointer(doc, current.$ref);
		if (target === undefined) {
			return { value: {}, ref: current.$ref, missing: current.$ref };
		}
		ref = current.$ref;
		current = target;
	}
	return { value: current, ref, missing: null, cycle: false };
}

function typeLabel(schema) {
	const type = Array.isArray(schema.type)
		? [...schema.type].sort().join("|")
		: schema.type;
	if (type) return String(type);
	if (schema.properties) return "object";
	if (schema.items) return "array";
	return "any";
}

function addChange(changes, location, message) {
	changes.push({ location, message });
}

function compareEnum(base, current, location, direction, changes) {
	const baseEnum = Array.isArray(base.enum) ? base.enum : null;
	const currentEnum = Array.isArray(current.enum) ? current.enum : null;
	if (!baseEnum && !currentEnum) return;
	const key = (value) => JSON.stringify(value);
	const baseKeys = new Set((baseEnum ?? []).map(key));
	const currentKeys = new Set((currentEnum ?? []).map(key));
	if (!baseEnum && currentEnum) {
		if (direction === "request") {
			addChange(changes, location, "enum added (request values narrowed)");
		}
		return;
	}
	if (baseEnum && !currentEnum) {
		if (direction === "response") {
			addChange(changes, location, "response enum removed (values unrestricted)");
		}
		return;
	}
	if (direction === "request") {
		const removed = [...baseKeys].filter((value) => !currentKeys.has(value));
		if (removed.length > 0) {
			addChange(
				changes,
				location,
				`request enum value(s) removed: ${removed.join(", ")}`,
			);
		}
		return;
	}
	const added = [...currentKeys].filter((value) => !baseKeys.has(value));
	if (added.length > 0) {
		addChange(
			changes,
			location,
			`response enum value(s) added: ${added.join(", ")}`,
		);
	}
}

function compareRequestConstraints(base, current, location, direction, changes) {
	if (direction !== "request") return;
	const upperBounds = ["maxLength", "maximum"];
	for (const key of ["minLength", "minimum"]) {
		const baseValue = base[key] ?? null;
		const currentValue = current[key] ?? null;
		if (currentValue === null) continue;
		if (baseValue === null || currentValue > baseValue) {
			addChange(
				changes,
				location,
				`request ${key} restricted (${baseValue ?? "none"} -> ${currentValue})`,
			);
		}
	}
	for (const key of upperBounds) {
		const baseValue = base[key] ?? null;
		const currentValue = current[key] ?? null;
		if (currentValue === null) continue;
		if (baseValue === null || currentValue < baseValue) {
			addChange(
				changes,
				location,
				`request ${key} restricted (${baseValue ?? "none"} -> ${currentValue})`,
			);
		}
	}
	if (
		typeof current.pattern === "string" &&
		current.pattern !== (base.pattern ?? null)
	) {
		addChange(changes, location, "request pattern added or changed");
	}
}

function compareComposition(base, current, location, direction, context) {
	const { changes } = context;
	for (const keyword of ["allOf", "oneOf", "anyOf"]) {
		const baseList = Array.isArray(base[keyword]) ? base[keyword] : null;
		const currentList = Array.isArray(current[keyword])
			? current[keyword]
			: null;
		if (!baseList && !currentList) continue;
		if (baseList && !currentList) {
			addChange(changes, location, `${keyword} removed`);
			continue;
		}
		if (!baseList && currentList) {
			addChange(changes, location, `${keyword} added`);
			continue;
		}
		if (baseList.length !== currentList.length) {
			addChange(
				changes,
				location,
				`${keyword} variant count changed (${baseList.length} -> ${currentList.length})`,
			);
			continue;
		}
		for (let index = 0; index < baseList.length; index += 1) {
			compareSchema(
				baseList[index],
				currentList[index],
				`${location}.${keyword}[${index}]`,
				direction,
				context,
			);
		}
	}
}

function compareSchema(baseRaw, currentRaw, location, direction, context) {
	const { baseDoc, currentDoc, changes, stack } = context;
	if (baseRaw === undefined) return;
	const baseResolved = deref(baseRaw, baseDoc);
	const currentResolved = deref(currentRaw, currentDoc);
	if (currentResolved.missing) {
		addChange(
			changes,
			location,
			`schema reference removed or unresolved: ${currentResolved.missing}`,
		);
		return;
	}
	if (baseResolved.missing) return;
	const cycleKey =
		baseResolved.ref || currentResolved.ref
			? `${baseResolved.ref ?? ""}|${currentResolved.ref ?? ""}|${direction}`
			: null;
	if (cycleKey && stack.has(cycleKey)) return;
	if (cycleKey) stack.add(cycleKey);
	try {
		const base = baseResolved.value;
		const current = currentResolved.value;
		if (
			base === null ||
			current === null ||
			typeof base !== "object" ||
			typeof current !== "object"
		) {
			return;
		}

		const baseType = typeLabel(base);
		const currentType = typeLabel(current);
		if (baseType !== currentType) {
			addChange(
				changes,
				location,
				`schema type changed (${baseType} -> ${currentType})`,
			);
			return;
		}

		if (typeof base.format === "string" && base.format !== current.format) {
			addChange(
				changes,
				location,
				`format changed (${base.format} -> ${current.format ?? "none"})`,
			);
		}
		if (base.nullable === true && current.nullable !== true) {
			addChange(changes, location, "nullable removed");
		}

		compareEnum(base, current, location, direction, changes);
		compareComposition(base, current, location, direction, context);
		compareRequestConstraints(base, current, location, direction, changes);

		if (base.items !== undefined || current.items !== undefined) {
			if (base.items !== undefined && current.items === undefined) {
				addChange(changes, location, "array items schema removed");
			} else if (base.items !== undefined && current.items !== undefined) {
				compareSchema(
					base.items,
					current.items,
					`${location}[]`,
					direction,
					context,
				);
			}
		}

		const baseProps =
			base.properties && typeof base.properties === "object"
				? base.properties
				: {};
		const currentProps =
			current.properties && typeof current.properties === "object"
				? current.properties
				: {};
		const baseRequired = new Set(
			Array.isArray(base.required) ? base.required : [],
		);
		const currentRequired = new Set(
			Array.isArray(current.required) ? current.required : [],
		);

		for (const [name, baseProp] of Object.entries(baseProps)) {
			const propLocation = `${location}.${name}`;
			if (!(name in currentProps)) {
				addChange(changes, propLocation, "property removed");
				continue;
			}
			if (
				direction === "request" &&
				currentRequired.has(name) &&
				!baseRequired.has(name)
			) {
				addChange(changes, propLocation, "request property became required");
			}
			if (
				direction === "response" &&
				baseRequired.has(name) &&
				!currentRequired.has(name)
			) {
				addChange(
					changes,
					propLocation,
					"required response property became optional",
				);
			}
			compareSchema(
				baseProp,
				currentProps[name],
				propLocation,
				direction,
				context,
			);
		}

		for (const name of Object.keys(currentProps)) {
			if (name in baseProps) continue;
			if (direction === "request" && currentRequired.has(name)) {
				addChange(
					changes,
					`${location}.${name}`,
					"required request property added",
				);
			}
		}
		for (const name of currentRequired) {
			if (name in baseProps || name in currentProps) continue;
			if (direction === "request" && !baseRequired.has(name)) {
				addChange(
					changes,
					`${location}.${name}`,
					"required request property added",
				);
			}
		}

		const baseAdditional = base.additionalProperties;
		const currentAdditional = current.additionalProperties;
		if (
			baseAdditional !== undefined ||
			currentAdditional !== undefined
		) {
			const baseAllows = baseAdditional !== false;
			const currentAllows = currentAdditional !== false;
			if (
				direction === "request" &&
				baseAllows &&
				!currentAllows
			) {
				addChange(changes, location, "additionalProperties restricted");
			}
			if (
				direction === "response" &&
				!baseAllows &&
				currentAllows
			) {
				addChange(changes, location, "additionalProperties expanded");
			}
		}
	} finally {
		if (cycleKey) stack.delete(cycleKey);
	}
}

function resolveObject(value, doc) {
	if (value === undefined) return undefined;
	const resolved = deref(value, doc);
	if (resolved.missing) return { __missingRef: resolved.missing };
	return resolved.value;
}

function compareContent(
	baseContent,
	currentContent,
	location,
	direction,
	context,
) {
	const baseMedia = baseContent && typeof baseContent === "object" ? baseContent : {};
	const currentMedia =
		currentContent && typeof currentContent === "object"
			? currentContent
			: {};
	for (const [mediaType, baseEntry] of Object.entries(baseMedia)) {
		const mediaLocation = `${location}[${mediaType}]`;
		if (!(mediaType in currentMedia)) {
			addChange(context.changes, mediaLocation, "media type removed");
			continue;
		}
		const baseSchema = baseEntry?.schema;
		const currentSchema = currentMedia[mediaType]?.schema;
		if (baseSchema !== undefined) {
			if (currentSchema === undefined) {
				addChange(context.changes, mediaLocation, "content schema removed");
				continue;
			}
			compareSchema(
				baseSchema,
				currentSchema,
				mediaLocation,
				direction,
				context,
			);
		}
	}
}

function parameterMap(parameters, doc) {
	const map = new Map();
	for (const raw of parameters ?? []) {
		const parameter = resolveObject(raw, doc);
		if (!parameter || parameter.__missingRef) continue;
		if (typeof parameter.name !== "string" || typeof parameter.in !== "string") {
			continue;
		}
		map.set(`${parameter.in}:${parameter.name}`, parameter);
	}
	return map;
}

function compareParameters(
	baseOp,
	currentOp,
	location,
	baseDoc,
	currentDoc,
	context,
) {
	const baseParams = parameterMap(baseOp.parameters, baseDoc);
	const currentParams = parameterMap(currentOp.parameters, currentDoc);
	for (const [key, baseParam] of baseParams) {
		const paramLocation = `${location}.parameters.${key}`;
		const currentParam = currentParams.get(key);
		if (!currentParam) {
			addChange(context.changes, paramLocation, "parameter removed");
			continue;
		}
		if (baseParam.required !== true && currentParam.required === true) {
			addChange(context.changes, paramLocation, "parameter became required");
		}
		if (baseParam.schema !== undefined || currentParam.schema !== undefined) {
			if (baseParam.schema !== undefined && currentParam.schema === undefined) {
				addChange(context.changes, paramLocation, "parameter schema removed");
			} else if (baseParam.schema !== undefined) {
				compareSchema(
					baseParam.schema,
					currentParam.schema,
					paramLocation,
					"request",
					context,
				);
			}
		}
		if (baseParam.content || currentParam.content) {
			compareContent(
				baseParam.content,
				currentParam.content,
				`${paramLocation}.content`,
				"request",
				context,
			);
		}
	}
	for (const [key, currentParam] of currentParams) {
		if (baseParams.has(key)) continue;
		if (currentParam.required === true) {
			addChange(
				context.changes,
				`${location}.parameters.${key}`,
				"required parameter added",
			);
		}
	}
}

function compareRequestBody(
	baseOp,
	currentOp,
	location,
	baseDoc,
	currentDoc,
	context,
) {
	const baseBody = baseOp.requestBody
		? resolveObject(baseOp.requestBody, baseDoc)
		: undefined;
	const currentBody = currentOp.requestBody
		? resolveObject(currentOp.requestBody, currentDoc)
		: undefined;
	const bodyLocation = `${location}.requestBody`;
	if (baseBody) {
		if (!currentBody) {
			addChange(context.changes, bodyLocation, "request body removed");
			return;
		}
		if (baseBody.required !== true && currentBody.required === true) {
			addChange(context.changes, bodyLocation, "request body became required");
		}
		compareContent(
			baseBody.content,
			currentBody.content,
			`${bodyLocation}.content`,
			"request",
			context,
		);
	} else if (currentBody && currentBody.required === true) {
		addChange(context.changes, bodyLocation, "required request body added");
	}
}

function compareResponses(
	baseOp,
	currentOp,
	location,
	baseDoc,
	currentDoc,
	context,
) {
	const baseResponses =
		baseOp.responses && typeof baseOp.responses === "object"
			? baseOp.responses
			: {};
	const currentResponses =
		currentOp.responses && typeof currentOp.responses === "object"
			? currentOp.responses
			: {};
	for (const [status, rawBaseResponse] of Object.entries(baseResponses)) {
		const responseLocation = `${location}.responses.${status}`;
		if (!(status in currentResponses)) {
			addChange(context.changes, responseLocation, "response removed");
			continue;
		}
		const baseResponse = resolveObject(rawBaseResponse, baseDoc);
		const currentResponse = resolveObject(
			currentResponses[status],
			currentDoc,
		);
		if (baseResponse?.__missingRef) continue;
		if (currentResponse?.__missingRef) {
			addChange(
				context.changes,
				responseLocation,
				`response reference removed or unresolved: ${currentResponse.__missingRef}`,
			);
			continue;
		}
		if (baseResponse?.content || currentResponse?.content) {
			compareContent(
				baseResponse.content,
				currentResponse.content,
				`${responseLocation}.content`,
				"response",
				context,
			);
		}
	}
}

function compareOperation(
	baseOp,
	currentOp,
	location,
	baseDoc,
	currentDoc,
	context,
) {
	compareParameters(
		baseOp,
		currentOp,
		location,
		baseDoc,
		currentDoc,
		context,
	);
	compareRequestBody(
		baseOp,
		currentOp,
		location,
		baseDoc,
		currentDoc,
		context,
	);
	compareResponses(
		baseOp,
		currentOp,
		location,
		baseDoc,
		currentDoc,
		context,
	);
}

export function compareOpenApiDocuments(baseDoc, currentDoc) {
	const changes = [];
	const context = { baseDoc, currentDoc, changes, stack: new Set() };
	const basePaths =
		baseDoc?.paths && typeof baseDoc.paths === "object" ? baseDoc.paths : {};
	const currentPaths =
		currentDoc?.paths && typeof currentDoc.paths === "object"
			? currentDoc.paths
			: {};
	for (const [pathName, rawBasePath] of Object.entries(basePaths)) {
		if (!(pathName in currentPaths)) {
			addChange(changes, pathName, "path removed");
			continue;
		}
		const basePath = resolveObject(rawBasePath, baseDoc);
		const currentPath = resolveObject(currentPaths[pathName], currentDoc);
		if (!basePath || !currentPath) continue;
		for (const method of METHODS) {
			const baseOp = basePath[method];
			if (!baseOp) continue;
			const location = `${method.toUpperCase()} ${pathName}`;
			const currentOp = currentPath[method];
			if (!currentOp) {
				addChange(changes, location, "operation removed");
				continue;
			}
			compareOperation(
				baseOp,
				currentOp,
				location,
				baseDoc,
				currentDoc,
				context,
			);
		}
	}
	return changes;
}

function tryGit(repo, args) {
	try {
		return {
			ok: true,
			stdout: execFileSync("git", ["-C", repo, ...args], {
				encoding: "utf8",
				stdio: ["ignore", "pipe", "pipe"],
			}),
		};
	} catch (error) {
		return {
			ok: false,
			stdout: "",
			stderr: error?.stderr?.toString?.() ?? String(error),
		};
	}
}

export function loadSpecFromGit(repo, ref, specRelative = "openapi/openapi-v1.json") {
	const result = tryGit(repo, ["show", `${ref}:${specRelative}`]);
	if (!result.ok) {
		throw new Error(
			`could not read ${specRelative} from git ref ${JSON.stringify(ref)} in ${repo}: ${result.stderr.trim().split("\n")[0] ?? "unknown error"}`,
		);
	}
	return JSON.parse(result.stdout);
}

export function resolveBaseSpec({
	repo,
	specRelative = "openapi/openapi-v1.json",
	base = process.env.OPENAPI_BASE_REF,
} = {}) {
	if (base) {
		if (existsSync(base)) {
			return {
				source: `file ${path.resolve(base)}`,
				spec: JSON.parse(readFileSync(base, "utf8")),
			};
		}
		return {
			source: `git ${base} (${repo})`,
			spec: loadSpecFromGit(repo, base, specRelative),
		};
	}
	for (const ref of ["origin/main", "HEAD"]) {
		const exists = tryGit(repo, ["rev-parse", "--verify", "--quiet", ref]);
		if (!exists.ok) continue;
		return {
			source: `git ${ref} (${repo})`,
			spec: loadSpecFromGit(repo, ref, specRelative),
		};
	}
	throw new Error(
		`could not resolve a base revision in ${repo}; pass --base <git-ref|file> or set OPENAPI_BASE_REF`,
	);
}

export function runOpenApiCompat({
	repo,
	current,
	base,
	specRelative = "openapi/openapi-v1.json",
} = {}) {
	const resolvedRepo = path.resolve(repo);
	const currentPath = current
		? path.resolve(current)
		: path.join(resolvedRepo, specRelative);
	if (!existsSync(currentPath)) {
		throw new Error(`current OpenAPI spec not found: ${currentPath}`);
	}
	const currentSpec = JSON.parse(readFileSync(currentPath, "utf8"));
	const baseSpec = resolveBaseSpec({ repo: resolvedRepo, specRelative, base });
	const changes = compareOpenApiDocuments(baseSpec.spec, currentSpec);
	return {
		currentPath,
		baseSource: baseSpec.source,
		changes,
		pathCount: Object.keys(currentSpec.paths ?? {}).length,
		operationCount: Object.values(currentSpec.paths ?? {}).reduce(
			(count, item) =>
				count +
				METHODS.filter((method) => Boolean(item?.[method])).length,
			0,
		),
		schemaCount: Object.keys(
			currentSpec.components?.schemas ?? {},
		).length,
	};
}

function parseArgs(argv) {
	const options = {
		repo: path.resolve(
			path.dirname(fileURLToPath(import.meta.url)),
			"..",
			"..",
			"platform",
		),
		current: undefined,
		base: undefined,
	};
	for (let index = 0; index < argv.length; index += 1) {
		const arg = argv[index];
		if (arg === "--repo") options.repo = path.resolve(argv[++index]);
		else if (arg === "--current") options.current = path.resolve(argv[++index]);
		else if (arg === "--base") options.base = argv[++index];
		else if (arg === "--help" || arg === "-h") options.help = true;
		else throw new Error(`unknown argument: ${arg}`);
	}
	return options;
}

function main() {
	let options;
	try {
		options = parseArgs(process.argv.slice(2));
	} catch (error) {
		console.error(`openapi-compat: ${error instanceof Error ? error.message : String(error)}`);
		process.exit(2);
	}
	if (options.help) {
		console.log(
			"Usage: node scripts/openapi-compat.mjs [--repo <platform-dir>] [--base <git-ref|file>] [--current <spec-file>]",
		);
		return;
	}
	let result;
	try {
		result = runOpenApiCompat(options);
	} catch (error) {
		console.error(
			`openapi-compat: ${error instanceof Error ? error.message : String(error)}`,
		);
		process.exit(2);
	}
	if (result.changes.length === 0) {
		console.log(
			`OpenAPI compatible with ${result.baseSource} (${result.pathCount} paths, ${result.operationCount} operations, ${result.schemaCount} schemas)`,
		);
		return;
	}
	for (const change of result.changes) {
		console.error(`BREAKING ${change.location}: ${change.message}`);
	}
	console.error(
		`\nOpenAPI breaking changes vs ${result.baseSource}: ${result.changes.length}`,
	);
	process.exit(1);
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
	main();
}
