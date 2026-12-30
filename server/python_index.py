"""Parse a JSON batch from stdin. Repository code is never imported."""
import ast
import json
import sys

sources = json.load(sys.stdin)
edges, resources, failed = [], [], []
symbols=[]
modules = {}
for path in sorted(sources):
    module = path[:-3].replace("/", ".").removesuffix(".__init__")
    modules[module] = path


def scan(file, body):
    tree = ast.parse(body)
    methods = {child for parent in ast.walk(tree) if isinstance(parent, ast.ClassDef) for child in parent.body}
    package = file.split("/")[:-1]
    seen = set()
    for node in ast.walk(tree):
        if isinstance(node,(ast.ClassDef,ast.FunctionDef,ast.AsyncFunctionDef)) and len(node.name)<=160 and len(symbols)<30000:
            kind="class" if isinstance(node,ast.ClassDef) else "method" if node in methods else "function"
            symbols.append(dict(file=file,line=node.lineno,name=node.name,kind=kind))
        targets = []
        if isinstance(node, ast.Import):
            targets = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            if node.level > len(package):
                continue
            prefix = package[:len(package) + 1 - node.level] if node.level else []
            base = ".".join(prefix + ([node.module] if node.module else []))
            for alias in node.names:
                child = f"{base}.{alias.name}"
                targets.append(child if child in modules else base)
        for target in targets:
            library = target.split(".")[0]
            if library in {"torch", "sklearn", "tensorflow", "keras", "transformers", "xgboost", "lightgbm", "jax"} and library not in seen:
                resources.append({"kind": "ML", "file": file, "line": node.lineno, "label": library})
                seen.add(library)
            dest = modules.get(target) or modules.get("src." + target)
            if dest and dest != file and dest not in seen:
                edges.append({"from": file, "to": dest, "line": node.lineno})
                seen.add(dest)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for deco in node.decorator_list:
                if not isinstance(deco, ast.Call) or not isinstance(deco.func, ast.Attribute):
                    continue
                method = deco.func.attr.upper()
                arg = deco.args[0] if deco.args else None
                if method in {"GET", "PUT", "POST", "PATCH", "DELETE", "OPTIONS", "HEAD"} and isinstance(arg, ast.Constant) and isinstance(arg.value, str) and arg.value.startswith("/"):
                    resources.append({"kind": "Route", "file": file, "line": deco.lineno,
                                      "label": f"{method} {arg.value}"})


for file, body in sources.items():
    try:
        scan(file, body)
    except (SyntaxError, ValueError, RecursionError):
        failed.append(file)
json.dump(dict(symbols=symbols,edges=edges, resources=resources, failed=failed), sys.stdout)
