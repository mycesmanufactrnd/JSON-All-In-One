document.addEventListener("DOMContentLoaded", function () {
    const input = document.getElementById("input");
    const output = document.getElementById("output");
    const compareInput = document.getElementById("compareInput");
    const comparePanel = document.getElementById("comparePanel");
    const loadingOverlay = document.getElementById("loadingOverlay");
    const modeButtons = document.querySelectorAll(".mode-btn");
    
    let selectedMode = "format";

    function updateLineNumbers(textarea, numberDiv) {
        if (!numberDiv) return;
        const lines = textarea.value.split('\n').length;
        let lineNumbersHTML = '';
        for (let i = 1; i <= lines; i++) {
            lineNumbersHTML += i + '\n';
        }
        numberDiv.textContent = lineNumbersHTML;
    }

    function syncScroll(textarea, numberDiv) {
        if (!numberDiv) return;
        numberDiv.scrollTop = textarea.scrollTop;
    }

    const editors = [
        { ta: input, num: document.getElementById("inputLineNumbers") },
        { ta: compareInput, num: document.getElementById("compareLineNumbers") },
        { ta: output, num: document.getElementById("outputLineNumbers") }
    ];

    editors.forEach(editor => {
        editor.ta.addEventListener('input', () => updateLineNumbers(editor.ta, editor.num));
        editor.ta.addEventListener('scroll', () => syncScroll(editor.ta, editor.num));
        updateLineNumbers(editor.ta, editor.num);
    });

    modeButtons.forEach(btn => {
        btn.addEventListener("click", function() {
            modeButtons.forEach(b => b.classList.remove("active"));
            this.classList.add("active");
            selectedMode = this.dataset.mode;
            comparePanel.style.display = (selectedMode === "diff") ? "flex" : "none";
            if (selectedMode === "diff") {
                updateLineNumbers(compareInput, document.getElementById("compareLineNumbers"));
            }
        });
    });

    function smartRepair(str) {
        if (!str) return "";
        let cleaned = str.replace(/[\u0000-\u001F\u007F-\u009F\uFEFF]/g, "").trim();
        cleaned = cleaned.replace(/'/g, '"');
        cleaned = cleaned.replace(/([{,]\s*)([a-zA-Z0-9_$]+?)\s*:/g, '$1"$2":');
        cleaned = cleaned.replace(/^([a-zA-Z0-9_$]+?)\s*:/, '"$1":');
        cleaned = cleaned.replace(/"\s*"/g, '": "');
        cleaned = cleaned.replace(/,\s*([\]}])/g, '$1'); 
        cleaned = cleaned.replace(/,\s*,/g, ','); 
        cleaned = cleaned.replace(/:\s*undefined/gi, ': null');
        cleaned = cleaned.replace(/:\s*NaN/gi, ': null');
        cleaned = cleaned.replace(/:\s*None/g, ': null'); 
        cleaned = cleaned.replace(/:\s*True/gi, ': true');
        cleaned = cleaned.replace(/:\s*False/gi, ': false');

        if (!cleaned.startsWith('{') && !cleaned.startsWith('[') && cleaned.includes(':')) {
            cleaned = '{' + cleaned + '}';
        }
        return cleaned;
    }

    document.getElementById("runBtn").addEventListener("click", function () {
        const rawInput = input.value.trim();
        if (!rawInput) {
            output.value = "⚠️ Please enter JSON content first.";
            updateLineNumbers(output, document.getElementById("outputLineNumbers"));
            return;
        }

        loadingOverlay.classList.add("active");

        setTimeout(() => {
            let processingVal;
            let isRepairMode = (selectedMode === "repair");

            if (isRepairMode) {
                processingVal = smartRepair(rawInput);
            } else {
                processingVal = rawInput;
            }

            try {
                const parsed = (selectedMode === "diff") ? null : JSON.parse(processingVal);
                
                switch (selectedMode) {
                    case "format":
                    case "repair": output.value = JSON.stringify(parsed, null, 4); break;
                    case "validate": output.value = "✅ Valid JSON!"; break;
                    case "minify": output.value = JSON.stringify(parsed); break;
                    case "sort": output.value = JSON.stringify(sortKeys(parsed), null, 4); break;
                    case "flatten": output.value = JSON.stringify(flattenJSON(parsed), null, 4); break;
                    case "ts": output.value = generateTS(parsed); break;
                    case "csv": output.value = runCsv(parsed); break;
                    case "diff": output.value = runDiff(); break;
                }
            } catch (e) {
                if (isRepairMode) {
                    output.value = processingVal; 
                } else {
                    output.value = "❌ Manual Fix Required:\n" + e.message.replace(/at position \d+/g, "") + 
                                   "\n\nTip: Switch to 'Smart Repair' mode.";
                }
            }

            loadingOverlay.classList.remove("active");
            updateLineNumbers(output, document.getElementById("outputLineNumbers"));
        }, 350); 
    });

    function sortKeys(obj) {
        if (typeof obj !== 'object' || obj === null) return obj;
        if (Array.isArray(obj)) return obj.map(sortKeys);
        return Object.keys(obj).sort().reduce((acc, key) => {
            acc[key] = sortKeys(obj[key]);
            return acc;
        }, {});
    }

    function flattenJSON(data) {
        const result = {};
        function recurse(cur, prop) {
            if (Object(cur) !== cur) {
                result[prop] = cur;
            } else if (Array.isArray(cur)) {
                for (let i = 0; i < cur.length; i++) recurse(cur[i], prop + "[" + i + "]");
                if (cur.length === 0) result[prop] = [];
            } else {
                let isEmpty = true;
                for (const p in cur) {
                    isEmpty = false;
                    recurse(cur[p], prop ? prop + "." + p : p);
                }
                if (isEmpty && prop) result[prop] = {};
            }
        }
        recurse(data, "");
        return result;
    }

    function generateTS(obj) {
        const sample = Array.isArray(obj) ? obj[0] : obj;
        if (!sample || typeof sample !== 'object') return "// Provide an object or array";
        let res = "interface RootObject {\n";
        for (const key in sample) {
            let type = typeof sample[key];
            if (sample[key] === null) type = "any";
            else if (Array.isArray(sample[key])) type = "any[]";
            res += `    ${key}: ${type};\n`;
        }
        return res + "}";
    }

    function runCsv(json) {
        const arr = Array.isArray(json) ? json : [json];
        const flat = arr.map(i => flattenJSON(i));
        const keys = [...new Set(flat.flatMap(Object.keys))];
        return [keys.join(','), ...flat.map(r => keys.map(k => {
            const v = r[k] ?? '';
            return typeof v === 'string' && v.includes(',') ? `"${v}"` : v;
        }).join(','))].join('\n');
    }

    function runDiff() {
        const text1 = input.value.trim();
        const text2 = compareInput.value.trim();
        if (!text2) return "❌ Please enter JSON in the 'Compare With' panel.";
        const lines1 = text1.split('\n');
        const lines2 = text2.split('\n');
        const maxLines = Math.max(lines1.length, lines2.length);
        let diffs = [];
        for (let i = 0; i < maxLines; i++) {
            const l1 = (lines1[i] || "").trim();
            const l2 = (lines2[i] || "").trim();
            if (l1 !== l2) {
                diffs.push(`📍 Line ${i + 1}\n🔹 L: ${l1 || "[Empty]"}\n🔸 R: ${l2 || "[Empty]"}`);
            }
        }
        return diffs.length === 0 ? "✅ Identical!" : `❌ Differences:\n\n` + diffs.join('\n\n---\n\n');
    }

    document.getElementById("clearBtn").addEventListener("click", function () {
        input.value = ""; output.value = ""; compareInput.value = "";
        input.focus();
        editors.forEach(e => updateLineNumbers(e.ta, e.num));
    });

    document.getElementById("copyBtn").addEventListener("click", function () {
        if (!output.value) return;
        navigator.clipboard.writeText(output.value);
        this.innerHTML = "✅ Copied!";
        setTimeout(() => this.innerHTML = "📋 Copy Result", 1500);
    });

    document.getElementById("downloadBtn").addEventListener("click", function () {
        if (!output.value || output.value.startsWith("❌")) return;
        const blob = new Blob([output.value], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const ext = selectedMode === "csv" ? "csv" : selectedMode === "ts" ? "ts" : "json";
        a.download = `result.${ext}`;
        a.click();
        URL.revokeObjectURL(url);
    });
});