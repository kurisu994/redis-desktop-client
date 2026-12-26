"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useTheme } from "next-themes";
import { useAppStore } from "@/stores/app-store";
import { useUpdateChecker } from "@/hooks/use-update-checker";
import { UpdateDialog } from "@/components/update-dialog";
import { getAppVersion } from "@/lib/tauri-api";
import {
  getUpdateProxyConfig,
  setUpdateProxyConfig,
  validateUpdateProxyUrl,
} from "@/lib/update-settings";
import type {
  UpdateProxyConfig,
  UpdateProxyValidationError,
} from "@/lib/update-settings";
import {
  listSshKnownHosts,
  removeSshKnownHost,
  type SshKnownHost,
} from "@/lib/tauri-api";
import { ConfirmDangerDialog } from "@/components/confirm-danger-dialog";
import {
  Settings,
  Globe,
  Palette,
  Keyboard,
  ArrowDownToLine,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  Shield,
  Trash2,
} from "lucide-react";

/** 当前应用版本号（构建时内联） */
const FALLBACK_APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "-";

/** 设置页面 */
export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { keySeparator, setKeySeparator } = useAppStore();
  const {
    updateAvailable,
    checking,
    checkError,
    autoUpdateEnabled,
    setAutoUpdate,
    manualCheck,
    dismissUpdate,
  } = useUpdateChecker();
  const [manualCheckDone, setManualCheckDone] = useState(false);
  const [appVersion, setAppVersion] = useState(FALLBACK_APP_VERSION);
  const [knownHosts, setKnownHosts] = useState<SshKnownHost[]>([]);
  const [knownHostsLoading, setKnownHostsLoading] = useState(false);
  const [knownHostToDelete, setKnownHostToDelete] =
    useState<SshKnownHost | null>(null);
  const [updateProxyConfig, setUpdateProxyConfigState] =
    useState<UpdateProxyConfig>(() => getUpdateProxyConfig());
  const { enabled: updateProxyEnabled, url: updateProxyUrl } =
    updateProxyConfig;

  useEffect(() => {
    let cancelled = false;

    getAppVersion()
      .then((version) => {
        if (!cancelled && version) {
          setAppVersion(version);
        }
      })
      .catch((err) => {
        console.warn("[设置] 获取当前版本失败:", err);
      });

    // 加载已信任 SSH 主机列表
    setKnownHostsLoading(true);
    listSshKnownHosts()
      .then((hosts) => {
        if (!cancelled) setKnownHosts(hosts);
      })
      .catch((err) => {
        console.warn("[设置] 加载 SSH known_hosts 失败:", err);
      })
      .finally(() => {
        if (!cancelled) setKnownHostsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  /** 持久化更新代理配置 */
  const persistUpdateProxyConfig = (enabled: boolean, url: string) => {
    const nextConfig = { enabled, url };
    setManualCheckDone(false);
    setUpdateProxyConfigState(nextConfig);
    setUpdateProxyConfig(nextConfig);
  };

  /** 删除已信任 SSH 主机 */
  const handleDeleteKnownHost = async (host: SshKnownHost) => {
    try {
      await removeSshKnownHost(host.host, host.port);
      setKnownHosts((prev) =>
        prev.filter((h) => h.host !== host.host || h.port !== host.port),
      );
    } catch (err) {
      console.error("[设置] 删除 SSH known_host 失败:", err);
    } finally {
      setKnownHostToDelete(null);
    }
  };

  const proxyValidationError = updateProxyEnabled
    ? validateUpdateProxyUrl(updateProxyUrl)
    : null;
  const proxyValidationMessage = getProxyValidationMessage(
    proxyValidationError,
    t,
  );

  /** 手动检查更新 */
  const handleManualCheck = async () => {
    setManualCheckDone(false);
    const success = await manualCheck();
    // 如果没有可用更新，显示"已是最新"
    setManualCheckDone(success);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-muted/20">
      <div className="max-w-xl mx-auto px-6 py-6 space-y-5">
        <div className="flex items-center gap-2 px-1">
          <Settings className="size-[18px] text-muted-foreground" />
          <h1 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
            {t("settings.title")}
          </h1>
        </div>

        {/* 外观 */}
        <SettingsGroup
          icon={<Palette className="size-3.5" />}
          title={t("settings.appearance")}
        >
          <SettingRow label={t("settings.theme")}>
            <Select value={theme || "dark"} onValueChange={setTheme}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dark">{t("theme.dark")}</SelectItem>
                <SelectItem value="light">{t("theme.light")}</SelectItem>
                <SelectItem value="system">{t("theme.system")}</SelectItem>
              </SelectContent>
            </Select>
          </SettingRow>
          <SettingRow label={t("settings.language")}>
            <Select
              value={i18n.language}
              onValueChange={(val) => i18n.changeLanguage(val)}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="zh-CN">{t("language.zhCN")}</SelectItem>
                <SelectItem value="en-US">{t("language.enUS")}</SelectItem>
              </SelectContent>
            </Select>
          </SettingRow>
        </SettingsGroup>

        {/* 通用 */}
        <SettingsGroup
          icon={<Globe className="size-3.5" />}
          title={t("settings.general")}
        >
          <SettingRow label={t("settings.keySeparator")}>
            <Input
              value={keySeparator}
              onChange={(e) => setKeySeparator(e.target.value)}
              className="w-20 font-mono text-center"
            />
          </SettingRow>
        </SettingsGroup>

        {/* 更新 */}
        <SettingsGroup
          icon={<ArrowDownToLine className="size-3.5" />}
          title={t("update.title")}
        >
          <SettingRow label={t("settings.autoUpdate")}>
            <Switch
              checked={autoUpdateEnabled}
              onCheckedChange={setAutoUpdate}
            />
          </SettingRow>
          <SettingRow label={t("settings.updateProxy")}>
            <Switch
              checked={updateProxyEnabled}
              onCheckedChange={(enabled) =>
                persistUpdateProxyConfig(enabled, updateProxyUrl)
              }
            />
          </SettingRow>
          {updateProxyEnabled && (
            <div className="px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-4 text-[13px]">
                <span className="text-foreground">
                  {t("settings.updateProxyUrl")}
                </span>
                <Input
                  value={updateProxyUrl}
                  onChange={(e) =>
                    persistUpdateProxyConfig(updateProxyEnabled, e.target.value)
                  }
                  placeholder={t("settings.updateProxyPlaceholder")}
                  className="w-64 font-mono"
                />
              </div>
              <div
                className={`ml-auto w-64 text-xs leading-relaxed ${
                  proxyValidationMessage
                    ? "text-destructive"
                    : "text-muted-foreground"
                }`}
              >
                {proxyValidationMessage ?? t("settings.updateProxyHint")}
              </div>
            </div>
          )}
          <SettingRow label={t("settings.checkUpdate")}>
            <Button
              variant="outline"
              size="sm"
              onClick={handleManualCheck}
              disabled={checking || proxyValidationError !== null}
            >
              {checking ? (
                <>
                  <RefreshCw className="size-3.5 animate-spin" />
                  {t("update.checking")}
                </>
              ) : (
                t("settings.checkUpdate")
              )}
            </Button>
          </SettingRow>
          {/* 检查结果提示 */}
          {manualCheckDone && !updateAvailable && !checking && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-[#248A3D] dark:text-[#30D158] bg-[#34C759]/[0.06] dark:bg-[#30D158]/[0.08]">
              <CheckCircle className="size-3.5 shrink-0" />
              <span>{t("settings.upToDate")}</span>
            </div>
          )}
          {checkError && !checking && (
            <div className="flex items-start gap-2 px-3.5 py-2.5 text-xs text-destructive bg-destructive/[0.06]">
              <AlertCircle className="size-3.5 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="font-medium">
                  {t("settings.updateCheckFailed")}
                </div>
                <div className="mt-0.5 opacity-80 break-all">{checkError}</div>
              </div>
            </div>
          )}
        </SettingsGroup>

        {/* 快捷键说明 */}
        <SettingsGroup
          icon={<Keyboard className="size-3.5" />}
          title={t("shortcuts.title")}
        >
          <ShortcutRow
            label={t("shortcuts.commandPalette")}
            keys={["⌘", "K"]}
          />
          <ShortcutRow label={t("shortcuts.newConnection")} keys={["⌘", "N"]} />
          <ShortcutRow label={t("shortcuts.newCliTab")} keys={["⌘", "T"]} />
          <ShortcutRow label={t("shortcuts.search")} keys={["⌘", "F"]} />
          <ShortcutRow label={t("shortcuts.refreshKeys")} keys={["⌘", "R"]} />
          <ShortcutRow label={t("shortcuts.refreshKeysF5")} keys={["F5"]} />
          <ShortcutRow label={t("shortcuts.deleteKey")} keys={["⌘", "D"]} />
          <ShortcutRow label={t("shortcuts.deleteKey")} keys={["Delete"]} />
          <ShortcutRow label={t("shortcuts.saveEdit")} keys={["⌘", "S"]} />
          <ShortcutRow label={t("shortcuts.settings")} keys={["⌘", ","]} />
        </SettingsGroup>

        {/* SSH 安全 */}
        <SettingsGroup
          icon={<Shield className="size-3.5" />}
          title={t("settings.sshSecurity")}
        >
          <p className="px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
            {t("settings.sshSecurityHint")}
          </p>
          {knownHostsLoading ? (
            <p className="px-3.5 py-3 text-xs text-muted-foreground">
              {t("update.checking")}
            </p>
          ) : knownHosts.length === 0 ? (
            <p className="px-3.5 py-3 text-xs text-muted-foreground">
              {t("settings.sshKnownHostsEmpty")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-muted/50 border-b border-border/60">
                  <tr>
                    <th className="px-3.5 py-2 text-left text-xs font-medium text-muted-foreground">
                      {t("settings.sshKnownHostHost")}
                    </th>
                    <th className="px-3.5 py-2 text-left text-xs font-medium text-muted-foreground w-20">
                      {t("settings.sshKnownHostPort")}
                    </th>
                    <th className="px-3.5 py-2 text-left text-xs font-medium text-muted-foreground">
                      {t("settings.sshKnownHostFingerprint")}
                    </th>
                    <th className="px-3.5 py-2 text-right text-xs font-medium text-muted-foreground w-14">
                      {t("actions.delete")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {knownHosts.map((h) => (
                    <tr
                      key={`${h.host}:${h.port}`}
                      className="hover:bg-accent/40 transition-colors"
                    >
                      <td className="px-3.5 py-2 font-mono text-xs text-foreground">
                        {h.host}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-xs tabular-nums text-muted-foreground">
                        {h.port}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-xs tabular-nums text-muted-foreground break-all">
                        {h.fingerprint}
                      </td>
                      <td className="px-3.5 py-2 text-right">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => setKnownHostToDelete(h)}
                          title={t("actions.delete")}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SettingsGroup>

        {/* 关于 */}
        <SettingsGroup
          icon={<Settings className="size-3.5" />}
          title={t("settings.about")}
        >
          <SettingRow label={t("settings.currentVersion")}>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {appVersion}
            </span>
          </SettingRow>
        </SettingsGroup>
      </div>

      {/* 设置页面内的更新弹窗 */}
      <UpdateDialog updateInfo={updateAvailable} onDismiss={dismissUpdate} />

      {/* 删除 SSH known_host 确认弹窗 */}
      <ConfirmDangerDialog
        isOpen={knownHostToDelete !== null}
        onClose={() => setKnownHostToDelete(null)}
        onConfirm={() => {
          if (knownHostToDelete) {
            handleDeleteKnownHost(knownHostToDelete);
          }
        }}
        title={t("actions.delete")}
        message={t("settings.sshKnownHostDeleteConfirm")}
      />
    </div>
  );
}

/** 获取更新代理校验提示文案 */
function getProxyValidationMessage(
  error: UpdateProxyValidationError | null,
  t: (key: string) => string,
): string | null {
  switch (error) {
    case "empty":
      return t("settings.updateProxyRequired");
    case "invalidUrl":
      return t("settings.updateProxyInvalid");
    case "unsupportedProtocol":
      return t("settings.updateProxyUnsupported");
    default:
      return null;
  }
}

/** Inset Grouped 设置分组卡片 */
function SettingsGroup({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="flex items-center gap-1.5 px-1 mb-1.5 text-xs font-semibold text-muted-foreground">
        <span className="opacity-85">{icon}</span>
        <h2>{title}</h2>
      </div>
      <div className="rounded-xl border border-border/70 bg-card shadow-2xs overflow-hidden divide-y divide-border/60">
        {children}
      </div>
    </section>
  );
}

/** 设置行 */
function SettingRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-[13px]">
      <span className="text-foreground">{label}</span>
      {children}
    </div>
  );
}

/** 快捷键展示行 */
function ShortcutRow({ label, keys }: { label: string; keys: string[] }) {
  return (
    <div className="flex items-center justify-between gap-4 px-3.5 py-2 text-[13px]">
      <span className="text-foreground/90">{label}</span>
      <div className="flex items-center gap-1">
        {keys.map((key, i) => (
          <kbd
            key={i}
            className="inline-flex min-w-[22px] items-center justify-center rounded-[5px] border border-border/80 bg-muted/70 px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow-2xs"
          >
            {key}
          </kbd>
        ))}
      </div>
    </div>
  );
}
