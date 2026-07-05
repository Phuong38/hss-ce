package main

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"strings"
)

type Symbol struct {
	Name      string `json:"name"`
	Type      string `json:"type"`
	Signature string `json:"signature"`
	StartLine int    `json:"startLine"`
	EndLine   int    `json:"endLine"`
}

type Import struct {
	Symbol string `json:"symbol"`
	From   string `json:"from"`
}

type Result struct {
	Symbols []Symbol `json:"symbols"`
	Imports []Import `json:"imports"`
	Summary string   `json:"summary"`
}

func main() {
	if len(os.Args) < 2 {
		fmt.Println(`{"error": "missing filepath"}`)
		os.Exit(1)
	}
	filePath := os.Args[1]
	fset := token.NewFileSet()
	f, err := parser.ParseFile(fset, filePath, nil, parser.ParseComments)
	if err != nil {
		fmt.Printf(`{"error": %q}`, err.Error())
		os.Exit(1)
	}

	var res Result
	res.Symbols = []Symbol{}
	res.Imports = []Import{}

	// Extract file/package summary
	if f.Doc != nil {
		res.Summary = strings.TrimSpace(f.Doc.Text())
	} else if len(f.Comments) > 0 {
		// Look for comments before package declaration
		var packageComments []string
		for _, commentGroup := range f.Comments {
			if commentGroup.Pos() < f.Package {
				packageComments = append(packageComments, commentGroup.Text())
			}
		}
		if len(packageComments) > 0 {
			res.Summary = strings.TrimSpace(strings.Join(packageComments, "\n"))
		}
	}
	
	// Clean summary line breaks
	if res.Summary != "" {
		lines := strings.Split(res.Summary, "\n")
		var cleaned []string
		for _, line := range lines {
			cleaned = append(cleaned, strings.TrimSpace(line))
		}
		res.Summary = strings.Join(cleaned, " ")
	}

	for _, spec := range f.Imports {
		pathVal := strings.Trim(spec.Path.Value, "\"")
		var sym string
		if spec.Name != nil {
			sym = spec.Name.Name
		} else {
			parts := strings.Split(pathVal, "/")
			sym = parts[len(parts)-1]
		}
		res.Imports = append(res.Imports, Import{Symbol: sym, From: pathVal})
	}

	for _, decl := range f.Decls {
		switch d := decl.(type) {
		case *ast.FuncDecl:
			start := fset.Position(d.Pos()).Line
			end := fset.Position(d.End()).Line
			name := d.Name.Name
			
			// Reconstruct signature
			var rec string
			if d.Recv != nil && len(d.Recv.List) > 0 {
				var recvParts []string
				for _, field := range d.Recv.List {
					typeName := exprToString(field.Type)
					if len(field.Names) > 0 {
						recvParts = append(recvParts, fmt.Sprintf("%s %s", field.Names[0].Name, typeName))
					} else {
						recvParts = append(recvParts, typeName)
					}
				}
				rec = fmt.Sprintf("(%s) ", strings.Join(recvParts, ", "))
			}
			
			params := []string{}
			for _, field := range d.Type.Params.List {
				typeName := exprToString(field.Type)
				if len(field.Names) > 0 {
					var names []string
					for _, n := range field.Names {
						names = append(names, n.Name)
					}
					params = append(params, fmt.Sprintf("%s %s", strings.Join(names, ", "), typeName))
				} else {
					params = append(params, typeName)
				}
			}
			
			results := []string{}
			if d.Type.Results != nil {
				for _, field := range d.Type.Results.List {
					typeName := exprToString(field.Type)
					if len(field.Names) > 0 {
						var names []string
						for _, n := range field.Names {
							names = append(names, n.Name)
						}
						results = append(results, fmt.Sprintf("%s %s", strings.Join(names, ", "), typeName))
					} else {
						results = append(results, typeName)
					}
				}
			}
			
			retStr := ""
			if len(results) > 0 {
				if len(results) == 1 && !strings.Contains(results[0], " ") {
					retStr = " " + results[0]
				} else {
					retStr = " (" + strings.Join(results, ", ") + ")"
				}
			}
			
			signature := fmt.Sprintf("func %s%s(%s)%s", rec, name, strings.Join(params, ", "), retStr)
			res.Symbols = append(res.Symbols, Symbol{
				Name:      name,
				Type:      "function",
				Signature: signature,
				StartLine: start,
				EndLine:   end,
			})
			
		case *ast.GenDecl:
			if d.Tok == token.TYPE {
				for _, spec := range d.Specs {
					typeSpec := spec.(*ast.TypeSpec)
					name := typeSpec.Name.Name
					start := fset.Position(typeSpec.Pos()).Line
					end := fset.Position(typeSpec.End()).Line
					
					var typeType string
					var sig string
					switch typeSpec.Type.(type) {
					case *ast.StructType:
						typeType = "struct"
						sig = fmt.Sprintf("type %s struct", name)
					case *ast.InterfaceType:
						typeType = "interface"
						sig = fmt.Sprintf("type %s interface", name)
					default:
						typeType = "type"
						sig = fmt.Sprintf("type %s %s", name, exprToString(typeSpec.Type))
					}
					
					res.Symbols = append(res.Symbols, Symbol{
						Name:      name,
						Type:      typeType,
						Signature: sig,
						StartLine: start,
						EndLine:   end,
					})
				}
			}
		}
	}

	data, _ := json.Marshal(res)
	fmt.Println(string(data))
}

func exprToString(expr ast.Expr) string {
	if expr == nil {
		return ""
	}
	switch t := expr.(type) {
	case *ast.Ident:
		return t.Name
	case *ast.StarExpr:
		return "*" + exprToString(t.X)
	case *ast.SelectorExpr:
		return exprToString(t.X) + "." + t.Sel.Name
	case *ast.ArrayType:
		return "[]" + exprToString(t.Elt)
	case *ast.MapType:
		return "map[" + exprToString(t.Key) + "]" + exprToString(t.Value)
	case *ast.InterfaceType:
		return "interface{}"
	case *ast.FuncType:
		return "func(...)"
	case *ast.Ellipsis:
		return "..." + exprToString(t.Elt)
	case *ast.ChanType:
		dir := ""
		if t.Dir == ast.SEND {
			dir = "chan<- "
		} else if t.Dir == ast.RECV {
			dir = "<-chan "
		} else {
			dir = "chan "
		}
		return dir + exprToString(t.Value)
	default:
		return "any"
	}
}
