// Fiddle's page: a title bar button and ⌘K command that open the panel, on every page.

import { IconButton } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	type Command,
	command,
	createPortal,
	DrawIcon,
	pageHold,
	useCommand,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState } from "react";
import { offer } from "./composer.ts";
import { mount, unmount } from "./live.ts";
import { messages } from "./messages.ts";
import { Panel } from "./panel.tsx";
import { fiddlePlugin } from "./plugin.ts";
import { repaint } from "./store.ts";

const OpenCommand: Command = { id: fiddlePlugin.id("open"), title: messages.message("open"), icon: DrawIcon };
const WAS_OPEN = "isagi.fiddle.open";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	command(self, OpenCommand);
	pageHold(self, Fiddle);
	composerPart(self, { slot: "controls", part: fiddlePlugin.id("insert"), component: Inserter });
});

function wasOpen(): boolean {
	try {
		return sessionStorage.getItem(WAS_OPEN) === "1";
	} catch {
		return false;
	}
}

function Fiddle() {
	const { t } = useMessages(messages);
	// An apply draws the page anew: the panel comes back to say what landed.
	const [open, setOpen] = useState(wasOpen);
	useCommand(OpenCommand, () => setOpen((was) => !was));
	useEffect(() => {
		try {
			sessionStorage.setItem(WAS_OPEN, open ? "1" : "0");
		} catch {
			// Private mode: the panel stays shut after a reload.
		}
		if (!open) return;
		mount();
		repaint();
		return unmount;
	}, [open]);
	return (
		<>
			<TitleBarItem id={fiddlePlugin.id("open")}>
				<IconButton
					aria-label={t("open")}
					aria-pressed={open}
					data-fiddle-open=""
					hierarchy="tertiary"
					onClick={() => setOpen(!open)}
				>
					<DrawIcon />
				</IconButton>
			</TitleBarItem>
			{open && createPortal(<Panel close={() => setOpen(false)} />, document.body)}
		</>
	);
}

/** Draws nothing: lends the composer's insert to the panel. */
function Inserter({ insert }: ComposerButtonProps) {
	const latest = useRef(insert);
	latest.current = insert;
	useEffect(() => offer((text) => latest.current(text)), []);
	return null;
}
