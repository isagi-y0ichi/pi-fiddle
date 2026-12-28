// The way into the chat: the composers on the page say how to insert text, the last one opened wins.

export type Insert = (text: string) => void;
const open: Insert[] = [];

export function offer(insert: Insert): () => void {
	open.push(insert);
	return () => {
		open.splice(open.indexOf(insert), 1);
	};
}

export function insertInChat(text: string): boolean {
	const insert = open.at(-1);
	insert?.(text);
	return insert !== undefined;
}
