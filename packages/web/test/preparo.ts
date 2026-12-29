import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

const dialog = HTMLDialogElement.prototype;
dialog.showModal ??= function showModal(this: HTMLDialogElement) {
  this.open = true;
  this.querySelector<HTMLElement>("button, input, a[href]")?.focus();
};
dialog.close ??= function close(this: HTMLDialogElement) {
  this.open = false;
};

afterEach(cleanup);
