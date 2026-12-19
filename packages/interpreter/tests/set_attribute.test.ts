import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
    rememberReportedValue,
    setAttributeInner,
} from "../src/ts/set_attribute";

// A plain object standing in for a field: the text it shows, and every text the host wrote.
class Field {
    tagName: string;
    type: string | undefined;
    shown = "";
    written: string[] = [];

    constructor(tagName = "TEXTAREA", type?: string) {
        this.tagName = tagName;
        this.type = type;
    }

    get value() {
        return this.shown;
    }

    set value(text: string) {
        this.shown = text;
        this.written.push(text);
    }

    // The keyboard changes the text and the field's input event reports it (native.ts).
    typed(text: string) {
        this.shown = text;
        rememberReportedValue(this as any, text);
    }
}

// The host's "set value", a render after the reports.
function answer(node: object, text: string) {
    setAttributeInner(node as any, "value", text, "");
}

describe("a field's own reports and the host's answers", () => {
    // The time the interpreter reads, in milliseconds.
    let clock = 0;
    let now: ReturnType<typeof spyOn>;
    beforeEach(() => {
        clock = 0;
        now = spyOn(performance, "now").mockImplementation(() => clock);
    });
    afterEach(() => now.mockRestore());

    test("an answer equal to the field's text writes nothing", () => {
        const node = new Field();
        node.typed("Hallo");
        answer(node, "Hallo");
        expect(node.written).toEqual([]);
        expect(node.value).toBe("Hallo");
    });

    test("a late answer to an older report writes nothing and the newer text stays", () => {
        for (const node of [new Field(), new Field("INPUT", "text")]) {
            node.typed("Helo");
            // The keyboard's correction, before the answer to its first step.
            node.typed("Hello");
            answer(node, "Helo");
            expect(node.value).toBe("Hello");
            answer(node, "Hello");
            expect(node.written).toEqual([]);
            expect(node.value).toBe("Hello");
        }
    });

    test("several reports are answered by one render of the newest", () => {
        const node = new Field();
        node.typed("H");
        node.typed("Ha");
        node.typed("Hal");
        answer(node, "Hal");
        expect(node.written).toEqual([]);
        // The answer settled the reports before it: the app's own "Ha" (it cut the
        // text) is no late answer and writes.
        answer(node, "Ha");
        expect(node.written).toEqual(["Ha"]);
        expect(node.value).toBe("Ha");
    });

    test("the app clearing the field after reports writes", () => {
        const answered = new Field();
        answered.typed("Bis");
        answered.typed("Bis gleich");
        answer(answered, "Bis gleich");
        answer(answered, "");
        expect(answered.written).toEqual([""]);
        expect(answered.value).toBe("");
        // Sent before the answers came: the render answers with the cleared draft.
        const waiting = new Field();
        waiting.typed("Bis");
        waiting.typed("Bis gleich");
        answer(waiting, "");
        expect(waiting.written).toEqual([""]);
        expect(waiting.value).toBe("");
    });

    test("a text the field never reported writes", () => {
        const node = new Field();
        node.typed("hallo");
        answer(node, "Hallo");
        expect(node.written).toEqual(["Hallo"]);
        // It ended the list: the earlier report no longer holds anything back.
        answer(node, "hallo");
        expect(node.written).toEqual(["Hallo", "hallo"]);
    });

    test("an expired report no longer protects", () => {
        const node = new Field();
        node.typed("Helo");
        clock = 100;
        node.typed("Hello");
        // "Helo" is 2050 ms old, "Hello" 1950 ms.
        clock = 2050;
        answer(node, "Helo");
        expect(node.written).toEqual(["Helo"]);
        expect(node.value).toBe("Helo");
    });

    test("a field keeps its last 16 reports", () => {
        const node = new Field();
        for (let step = 0; step <= 16; step++) {
            node.typed(`Text ${step}`);
        }
        // The first of 17 reports is gone; the second still holds its answer back.
        answer(node, "Text 1");
        expect(node.written).toEqual([]);
        answer(node, "Text 0");
        expect(node.written).toEqual(["Text 0"]);
    });

    test("a node without reports is written as before", () => {
        const node = new Field();
        node.shown = "typed";
        answer(node, "Helo");
        answer(node, "Helo");
        answer(node, "");
        expect(node.written).toEqual(["Helo", ""]);
    });

    test("a checkbox, radio button or file picker keeps no reports", () => {
        for (const type of ["checkbox", "radio", "file"]) {
            const node = new Field("INPUT", type);
            node.typed("Helo");
            node.typed("Hello");
            answer(node, "Helo");
            expect(node.written).toEqual(["Helo"]);
        }
    });

    test("an option's value is its attribute, as before", () => {
        const option = {
            tagName: "OPTION",
            value: "before",
            attributes: new Map<string, string>(),
            setAttribute(name: string, text: string) {
                this.attributes.set(name, text);
            },
            removeAttribute(name: string) {
                this.attributes.delete(name);
            },
        };
        rememberReportedValue(option as any, "typed");
        answer(option, "typed");
        expect(option.attributes.get("value")).toBe("typed");
        expect(option.value).toBe("before");
    });
});
