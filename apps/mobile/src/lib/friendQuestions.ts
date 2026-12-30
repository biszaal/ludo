/** What is asked before a request or a friendship ends. The Friends page and a player's
 *  window ask the same. Each resolves to true for "go on". */

import { confirm } from "../store/confirmStore";
import { t } from "../i18n";

export const askIgnore = (name: string) =>
  confirm({ title: t("friends.ignoreTitle", { name }), message: t("friends.cancelRequestBody"), confirmLabel: t("common.ignore"), destructive: true });

export const askCancel = (name: string) =>
  confirm({ title: t("friends.cancelRequestTitle"), message: t("friends.cancelBody", { name }), confirmLabel: t("friends.cancelRequest"), cancelLabel: t("common.keepIt") });

export const askRemove = (name: string) =>
  confirm({ title: t("friends.removeTitle", { name }), message: t("friends.removeBody"), confirmLabel: t("common.remove"), destructive: true });

export const askBlock = (name: string) =>
  confirm({ title: t("friends.blockTitle", { name }), message: t("friends.blockBody"), confirmLabel: t("friends.block"), destructive: true });
