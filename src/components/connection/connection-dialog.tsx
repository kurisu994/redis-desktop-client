"use client";

import { useState, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Shield,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  ChevronUp,
  ChevronDown,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { CapabilityNotice } from "@/components/connection/capability-notice";
import { translateIpcError } from "@/lib/tauri-api";
import {
  useConnectionStore,
  type ConnectionConfig,
  type ConnectionType,
  type SshConfig,
  type SshHop,
  type TlsConfig,
} from "@/stores/connection-store";
import {
  saveConnection,
  testConnection,
  listConnections,
} from "@/lib/tauri-api";

/** 测试结果状态 */
interface TestState {
  status: "idle" | "testing" | "success" | "error";
  message?: string;
}

/** 默认 SSH 跳板/终点主机 */
const defaultSshHop: SshHop = {
  host: "",
  port: 22,
  username: "root",
  authType: "password",
  password: "",
  privateKeyPath: "",
  passphrase: "",
};

/** 默认 SSH 隧道配置（单跳，阶段 4 UI 改造后支持多跳列表） */
const defaultSsh: SshConfig = {
  enabled: false,
  hops: [{ ...defaultSshHop }],
};

/** 默认 TLS 配置 */
const defaultTls: TlsConfig = {
  enabled: false,
  caCertPath: "",
  clientCertPath: "",
  clientKeyPath: "",
  skipVerify: false,
};

/** 新建/编辑连接对话框 */
export function ConnectionDialog() {
  const { t } = useTranslation();
  const { isDialogOpen, editingConnection, closeDialog, setConnections } =
    useConnectionStore();

  const isEditing = !!editingConnection;

  // 基本表单状态
  const [name, setName] = useState("");
  const [host, setHost] = useState("127.0.0.1");
  const [port, setPort] = useState("6379");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [db, setDb] = useState("0");
  /** 编辑时勾选则清空已存 Redis 密码；空框且未勾选表示保留 */
  const [clearPassword, setClearPassword] = useState(false);
  const [testState, setTestState] = useState<TestState>({ status: "idle" });
  const [saving, setSaving] = useState(false);

  // 连接类型
  const [connectionType, setConnectionType] =
    useState<ConnectionType>("standalone");

  // SSH 配置
  const [ssh, setSsh] = useState<SshConfig>({ ...defaultSsh });
  const isSshSupported = connectionType === "standalone";

  // TLS 配置
  const [tls, setTls] = useState<TlsConfig>({ ...defaultTls });

  // Sentinel 配置
  const [sentinelNodes, setSentinelNodes] = useState<
    { host: string; port: number }[]
  >([{ host: "127.0.0.1", port: 26379 }]);
  const [sentinelMaster, setSentinelMaster] = useState("mymaster");
  const [sentinelPassword, setSentinelPassword] = useState("");

  // Cluster 配置
  const [clusterNodes, setClusterNodes] = useState<
    { host: string; port: number }[]
  >([{ host: "127.0.0.1", port: 6379 }]);

  /** 对话框打开时初始化表单 */
  useEffect(() => {
    if (!isDialogOpen) return;
    setTestState({ status: "idle" });
    setSaving(false);
    setClearPassword(false);
    if (editingConnection) {
      setName(editingConnection.name);
      setHost(editingConnection.host);
      setPort(String(editingConnection.port));
      setUsername(editingConnection.username || "");
      setPassword(editingConnection.password || "");
      setDb(String(editingConnection.db));
      setConnectionType(editingConnection.connectionType || "standalone");
      setSsh(
        editingConnection.ssh
          ? { ...editingConnection.ssh }
          : { ...defaultSsh },
      );
      setTls(
        editingConnection.tls
          ? { ...editingConnection.tls }
          : { ...defaultTls },
      );
      if (editingConnection.sentinel) {
        setSentinelNodes([...editingConnection.sentinel.nodes]);
        setSentinelMaster(editingConnection.sentinel.masterName);
        setSentinelPassword(editingConnection.sentinel.sentinelPassword || "");
      } else {
        setSentinelNodes([{ host: "127.0.0.1", port: 26379 }]);
        setSentinelMaster("mymaster");
        setSentinelPassword("");
      }
      if (editingConnection.cluster) {
        setClusterNodes([...editingConnection.cluster.nodes]);
      } else {
        setClusterNodes([{ host: "127.0.0.1", port: 6379 }]);
      }
    } else {
      setName("");
      setHost("127.0.0.1");
      setPort("6379");
      setUsername("");
      setPassword("");
      setDb("0");
      setConnectionType("standalone");
      setSsh({ ...defaultSsh });
      setTls({ ...defaultTls });
      setSentinelNodes([{ host: "127.0.0.1", port: 26379 }]);
      setSentinelMaster("mymaster");
      setSentinelPassword("");
      setClusterNodes([{ host: "127.0.0.1", port: 6379 }]);
    }
  }, [isDialogOpen, editingConnection]);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) closeDialog();
    },
    [closeDialog],
  );

  /** 构建当前配置对象 */
  const buildConfig = useCallback((): ConnectionConfig => {
    const config: ConnectionConfig = {
      id: editingConnection?.id || crypto.randomUUID(),
      name,
      host,
      port: Number.isNaN(parseInt(port, 10)) ? 6379 : parseInt(port, 10),
      username: username || undefined,
      // 空框 / undefined = 保留已存密码；勾选清除则显式 clearPassword
      password: clearPassword ? undefined : password || undefined,
      clearPassword: clearPassword || undefined,
      db: Number.isNaN(parseInt(db, 10)) ? 0 : parseInt(db, 10),
      connectionType,
    };
    if (isSshSupported && ssh.enabled) config.ssh = ssh;
    if (tls.enabled) config.tls = tls;
    if (connectionType === "sentinel") {
      config.sentinel = {
        nodes: sentinelNodes,
        masterName: sentinelMaster,
        sentinelPassword: sentinelPassword || undefined,
      };
    }
    if (connectionType === "cluster") {
      config.cluster = { nodes: clusterNodes };
    }
    return config;
  }, [
    editingConnection,
    name,
    host,
    port,
    username,
    password,
    clearPassword,
    db,
    connectionType,
    isSshSupported,
    ssh,
    tls,
    sentinelNodes,
    sentinelMaster,
    sentinelPassword,
    clusterNodes,
  ]);

  /** 测试连接 */
  const handleTest = useCallback(async () => {
    setTestState({ status: "testing" });
    try {
      const result = await testConnection(buildConfig());
      if (result.success) {
        setTestState({
          status: "success",
          message: t("connection.latency", { ms: result.latency_ms }),
        });
      } else {
        const message = t(result.message, { defaultValue: result.message });
        setTestState({
          status: "error",
          message,
        });
        toast.error(
          `${t("connection.testFailed")}: ${message || t("connection.testFailed")}`,
        );
      }
    } catch (err) {
      const message = translateIpcError(err, t);
      setTestState({
        status: "error",
        message,
      });
      toast.error(`${t("connection.testFailed")}: ${message}`);
    }
  }, [buildConfig, t]);

  /** 保存连接配置 */
  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await saveConnection(buildConfig());
      const updated = await listConnections();
      setConnections(updated);
      closeDialog();
    } catch {
      toast.error(t("connection.saveFailed"));
    } finally {
      setSaving(false);
    }
  }, [buildConfig, closeDialog, setConnections, t]);

  /** 切换连接类型时同步收敛当前阶段不支持的 SSH 配置 */
  const handleConnectionTypeChange = (val: string) => {
    const nextType = val as ConnectionType;
    setConnectionType(nextType);
    if (nextType !== "standalone") {
      setSsh((prev) => ({ ...prev, enabled: false }));
    }
  };

  /** 更新 SSH 顶层字段（如 enabled） */
  const updateSsh = (patch: Partial<SshConfig>) =>
    setSsh((prev) => ({ ...prev, ...patch }));

  /** 整体替换 hops 列表 */
  const setHops = (hops: SshHop[]) => setSsh((prev) => ({ ...prev, hops }));

  /** 更新 TLS 配置字段 */
  const updateTls = (patch: Partial<TlsConfig>) =>
    setTls((prev) => ({ ...prev, ...patch }));

  return (
    <Dialog open={isDialogOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] flex flex-col gap-3.5 p-5">
        <DialogHeader className="gap-0">
          <DialogTitle>
            {isEditing ? t("connection.edit") : t("connection.new")}
          </DialogTitle>
          <DialogDescription className="sr-only" />
        </DialogHeader>

        <Tabs
          defaultValue="general"
          className="flex-1 min-h-0 flex flex-col gap-3"
        >
          <TabsList className="w-full shrink-0">
            <TabsTrigger value="general">{t("connection.general")}</TabsTrigger>
            <TabsTrigger value="ssh">{t("connection.sshTunnel")}</TabsTrigger>
            <TabsTrigger value="tls">
              <Shield className="size-3.5" />
              <span>SSL/TLS</span>
            </TabsTrigger>
          </TabsList>

          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
            {/* ========== 常规 Tab ========== */}
            <TabsContent value="general" className="mt-0">
              <div className="flex flex-col gap-3">
                {/* 基础连接与模式分组 */}
                <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium">
                      {t("connection.name")}
                    </Label>
                    <Input
                      placeholder={t("connection.namePlaceholder")}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  {/* 连接类型选择 */}
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium">
                      {t("connection.connectionType")}
                    </Label>
                    <Select
                      value={connectionType}
                      onValueChange={handleConnectionTypeChange}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="standalone">
                          {t("connection.standalone")}
                        </SelectItem>
                        <SelectItem value="sentinel">
                          {t("connection.sentinelMode")}
                        </SelectItem>
                        <SelectItem value="cluster">
                          {t("connection.clusterMode")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {(connectionType === "sentinel" ||
                      connectionType === "cluster") && (
                      <CapabilityNotice mode={connectionType} />
                    )}
                  </div>
                </div>

                {/* Standalone 主机与鉴权配置 */}
                {connectionType === "standalone" && (
                  <>
                    <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
                      <div className="flex gap-2.5">
                        <div className="space-y-1.5 flex-[3]">
                          <Label className="text-[13px] font-medium">
                            {t("connection.host")}
                          </Label>
                          <Input
                            value={host}
                            onChange={(e) => setHost(e.target.value)}
                            className="font-mono"
                            required
                          />
                        </div>
                        <div className="space-y-1.5 flex-1">
                          <Label className="text-[13px] font-medium">
                            {t("connection.port")}
                          </Label>
                          <Input
                            value={port}
                            onChange={(e) => setPort(e.target.value)}
                            className="font-mono tabular-nums"
                            required
                            type="number"
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-[13px] font-medium">
                          {t("connection.database")}
                        </Label>
                        <Input
                          value={db}
                          onChange={(e) => setDb(e.target.value)}
                          className="font-mono tabular-nums"
                          type="number"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
                      <div className="space-y-1.5">
                        <Label className="text-[13px] font-medium">
                          {t("connection.username")}
                        </Label>
                        <Input
                          value={username}
                          placeholder="default"
                          onChange={(e) => setUsername(e.target.value)}
                        />
                      </div>
                      <RedisPasswordField
                        password={password}
                        setPassword={setPassword}
                        clearPassword={clearPassword}
                        setClearPassword={setClearPassword}
                        isEditing={isEditing}
                        hasStoredPassword={!!editingConnection?.hasPassword}
                        t={t}
                        checkboxId="clear-redis-password-standalone"
                      />
                    </div>
                  </>
                )}

                {/* Sentinel 配置 */}
                {connectionType === "sentinel" && (
                  <SentinelForm
                    nodes={sentinelNodes}
                    setNodes={setSentinelNodes}
                    masterName={sentinelMaster}
                    setMasterName={setSentinelMaster}
                    sentinelPassword={sentinelPassword}
                    setSentinelPassword={setSentinelPassword}
                    username={username}
                    setUsername={setUsername}
                    password={password}
                    setPassword={setPassword}
                    clearPassword={clearPassword}
                    setClearPassword={setClearPassword}
                    isEditing={isEditing}
                    hasStoredPassword={!!editingConnection?.hasPassword}
                    db={db}
                    setDb={setDb}
                    t={t}
                  />
                )}

                {/* Cluster 配置 */}
                {connectionType === "cluster" && (
                  <ClusterForm
                    nodes={clusterNodes}
                    setNodes={setClusterNodes}
                    username={username}
                    setUsername={setUsername}
                    password={password}
                    setPassword={setPassword}
                    clearPassword={clearPassword}
                    setClearPassword={setClearPassword}
                    isEditing={isEditing}
                    hasStoredPassword={!!editingConnection?.hasPassword}
                    t={t}
                  />
                )}
              </div>
            </TabsContent>

            {/* ========== SSH 隧道 Tab ========== */}
            <TabsContent value="ssh" className="mt-0">
              <div className="flex flex-col gap-3">
                <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <Label
                    htmlFor="ssh-enable"
                    className="text-[13px] font-medium cursor-pointer"
                  >
                    {t("connection.enableSsh")}
                  </Label>
                  <Switch
                    id="ssh-enable"
                    checked={isSshSupported && ssh.enabled}
                    disabled={!isSshSupported}
                    onCheckedChange={(v) => updateSsh({ enabled: v })}
                  />
                </div>
                {!isSshSupported && (
                  <p className="rounded-xl border border-border/70 bg-muted/20 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                    {t("connection.sshStandaloneOnly")}
                  </p>
                )}
                {isSshSupported && ssh.enabled && (
                  <SshHopList
                    hops={ssh.hops}
                    onChange={setHops}
                    defaultHop={defaultSshHop}
                    t={t}
                  />
                )}
              </div>
            </TabsContent>

            {/* ========== SSL/TLS Tab ========== */}
            <TabsContent value="tls" className="mt-0">
              <div className="flex flex-col gap-3">
                <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <Label
                    htmlFor="tls-enable"
                    className="text-[13px] font-medium cursor-pointer"
                  >
                    {t("connection.enableTls")}
                  </Label>
                  <Switch
                    id="tls-enable"
                    checked={tls.enabled}
                    onCheckedChange={(v) => updateTls({ enabled: v })}
                  />
                </div>
                {tls.enabled && (
                  <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {t("capability.tls.supported")}
                    </p>
                    <div className="space-y-1.5">
                      <Label className="text-[13px] font-medium">
                        {t("connection.tlsCaCert")}
                      </Label>
                      <Input
                        value={tls.caCertPath || ""}
                        onChange={(e) =>
                          updateTls({ caCertPath: e.target.value })
                        }
                        className="font-mono"
                        placeholder="/path/to/ca.crt"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[13px] font-medium">
                        {t("connection.tlsClientCert")}
                      </Label>
                      <Input
                        value={tls.clientCertPath || ""}
                        onChange={(e) =>
                          updateTls({ clientCertPath: e.target.value })
                        }
                        className="font-mono"
                        placeholder="/path/to/client.crt"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[13px] font-medium">
                        {t("connection.tlsClientKey")}
                      </Label>
                      <Input
                        value={tls.clientKeyPath || ""}
                        onChange={(e) =>
                          updateTls({ clientKeyPath: e.target.value })
                        }
                        className="font-mono"
                        placeholder="/path/to/client.key"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-2.5">
                      <Label
                        htmlFor="tls-skip-verify"
                        className="text-xs font-medium text-[#B25000] dark:text-[#FF9F0A] cursor-pointer leading-snug"
                      >
                        {t("connection.tlsSkipVerify")}
                      </Label>
                      <Switch
                        id="tls-skip-verify"
                        size="sm"
                        checked={tls.skipVerify || false}
                        onCheckedChange={(v) => updateTls({ skipVerify: v })}
                      />
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>
          </div>
        </Tabs>

        {/* 测试结果提示微胶囊 */}
        {testState.status !== "idle" && (
          <div
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium tabular-nums shrink-0 ${
              testState.status === "testing"
                ? "border-border/70 bg-muted/40 text-muted-foreground"
                : testState.status === "success"
                  ? "border-[#34C759]/30 bg-[#34C759]/10 text-[#248A3D] dark:border-[#30D158]/30 dark:bg-[#30D158]/12 dark:text-[#30D158]"
                  : "border-destructive/25 bg-destructive/10 text-destructive"
            }`}
          >
            {testState.status === "testing" ? (
              <>
                <Loader2 className="size-3.5 animate-spin shrink-0" />
                <span>{t("connection.testing")}</span>
              </>
            ) : testState.status === "success" ? (
              <>
                <CheckCircle2 className="size-3.5 shrink-0" />
                <span>
                  {t("connection.testSuccess")} — {testState.message}
                </span>
              </>
            ) : (
              <>
                <XCircle className="size-3.5 shrink-0" />
                <span className="break-all">
                  {t("connection.testFailed")}: {testState.message}
                </span>
              </>
            )}
          </div>
        )}

        <DialogFooter className="sm:justify-between border-t border-border/60 pt-3">
          <Button
            variant="outline"
            onClick={handleTest}
            disabled={testState.status === "testing"}
          >
            {testState.status === "testing" && (
              <Loader2 className="animate-spin" />
            )}
            {t("connection.test")}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={closeDialog}>
              {t("actions.cancel")}
            </Button>
            <Button onClick={() => handleSave()} disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              {t("actions.save")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Redis 密码：空框保留；编辑时可勾选清除已存密码 */
function RedisPasswordField({
  password,
  setPassword,
  clearPassword,
  setClearPassword,
  isEditing,
  hasStoredPassword,
  t,
  checkboxId = "clear-redis-password",
}: {
  password: string;
  setPassword: (v: string) => void;
  clearPassword: boolean;
  setClearPassword: (v: boolean) => void;
  isEditing: boolean;
  hasStoredPassword: boolean;
  t: (key: string) => string;
  checkboxId?: string;
}) {
  const [isVisible, setIsVisible] = useState(false);
  const showClear = isEditing && hasStoredPassword;
  return (
    <div className="space-y-1.5">
      <PasswordInput
        label={t("connection.password")}
        value={clearPassword ? "" : password}
        onValueChange={(v) => {
          if (clearPassword) setClearPassword(false);
          setPassword(v);
        }}
        isVisible={isVisible}
        onToggle={() => setIsVisible((v) => !v)}
        disabled={clearPassword}
        placeholder={
          showClear && !clearPassword
            ? t("connection.passwordKeepHint")
            : undefined
        }
      />
      {showClear && (
        <div className="flex items-center gap-2 pt-0.5">
          <Checkbox
            id={checkboxId}
            checked={clearPassword}
            onCheckedChange={(checked) => {
              const next = !!checked;
              setClearPassword(next);
              if (next) setPassword("");
            }}
          />
          <label
            htmlFor={checkboxId}
            className="text-xs cursor-pointer text-muted-foreground"
          >
            {t("connection.clearPassword")}
          </label>
        </div>
      )}
    </div>
  );
}

/** 密码输入框（带显隐切换） */
function PasswordInput({
  label,
  value,
  onValueChange,
  isVisible,
  onToggle,
  disabled,
  placeholder,
}: {
  label: string;
  value: string;
  onValueChange: (v: string) => void;
  isVisible: boolean;
  onToggle: () => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[13px] font-medium">{label}</Label>
      <div className="relative">
        <Input
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          type={isVisible ? "text" : "password"}
          className="pr-8"
          disabled={disabled}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus:outline-none transition-colors"
          onClick={onToggle}
          aria-label={isVisible ? "隐藏密码" : "显示密码"}
        >
          {isVisible ? (
            <EyeOff className="size-3.5" />
          ) : (
            <Eye className="size-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}

/** Sentinel 节点配置表单 */
function SentinelForm({
  nodes,
  setNodes,
  masterName,
  setMasterName,
  sentinelPassword,
  setSentinelPassword,
  username,
  setUsername,
  password,
  setPassword,
  clearPassword,
  setClearPassword,
  isEditing,
  hasStoredPassword,
  db,
  setDb,
  t,
}: {
  nodes: { host: string; port: number }[];
  setNodes: (nodes: { host: string; port: number }[]) => void;
  masterName: string;
  setMasterName: (v: string) => void;
  sentinelPassword: string;
  setSentinelPassword: (v: string) => void;
  username: string;
  setUsername: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  clearPassword: boolean;
  setClearPassword: (v: boolean) => void;
  isEditing: boolean;
  hasStoredPassword: boolean;
  db: string;
  setDb: (v: string) => void;
  t: (key: string) => string;
}) {
  return (
    <>
      <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium">
            {t("connection.sentinelMaster")}
          </Label>
          <Input
            value={masterName}
            onChange={(e) => setMasterName(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] font-medium text-foreground">
            {t("connection.sentinelNodes")}
          </div>
          <div className="space-y-2">
            {nodes.map((node, i) => (
              <div key={i} className="flex gap-2 items-center">
                <Input
                  value={node.host}
                  onChange={(e) => {
                    const copy = [...nodes];
                    copy[i] = { ...copy[i], host: e.target.value };
                    setNodes(copy);
                  }}
                  className="flex-[3] font-mono"
                  placeholder="127.0.0.1"
                />
                <Input
                  value={String(node.port)}
                  onChange={(e) => {
                    const copy = [...nodes];
                    copy[i] = {
                      ...copy[i],
                      port: parseInt(e.target.value, 10) || 26379,
                    };
                    setNodes(copy);
                  }}
                  type="number"
                  className="flex-1 font-mono tabular-nums"
                  placeholder="26379"
                />
                {nodes.length > 1 && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => setNodes(nodes.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            ))}
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setNodes([...nodes, { host: "127.0.0.1", port: 26379 }])
            }
          >
            <Plus className="size-3.5" />
            {t("connection.addNode")}
          </Button>
        </div>
        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium">
            {t("connection.sentinelPasswordLabel")}
          </Label>
          <Input
            value={sentinelPassword}
            onChange={(e) => setSentinelPassword(e.target.value)}
            type="password"
          />
        </div>
      </div>

      <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium">
            {t("connection.username")}
          </Label>
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <RedisPasswordField
          password={password}
          setPassword={setPassword}
          clearPassword={clearPassword}
          setClearPassword={setClearPassword}
          isEditing={isEditing}
          hasStoredPassword={hasStoredPassword}
          t={t}
          checkboxId="clear-redis-password-sentinel"
        />
        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium">
            {t("connection.database")}
          </Label>
          <Input
            value={db}
            onChange={(e) => setDb(e.target.value)}
            className="font-mono tabular-nums"
            type="number"
          />
        </div>
      </div>
    </>
  );
}

/** Cluster 节点配置表单 */
function ClusterForm({
  nodes,
  setNodes,
  username,
  setUsername,
  password,
  setPassword,
  clearPassword,
  setClearPassword,
  isEditing,
  hasStoredPassword,
  t,
}: {
  nodes: { host: string; port: number }[];
  setNodes: (nodes: { host: string; port: number }[]) => void;
  username: string;
  setUsername: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  clearPassword: boolean;
  setClearPassword: (v: boolean) => void;
  isEditing: boolean;
  hasStoredPassword: boolean;
  t: (key: string) => string;
}) {
  return (
    <>
      <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
        <div className="text-[13px] font-medium text-foreground">
          {t("connection.clusterNodes")}
        </div>
        <div className="space-y-2">
          {nodes.map((node, i) => (
            <div key={i} className="flex gap-2 items-center">
              <Input
                value={node.host}
                onChange={(e) => {
                  const copy = [...nodes];
                  copy[i] = { ...copy[i], host: e.target.value };
                  setNodes(copy);
                }}
                className="flex-[3] font-mono"
                placeholder="127.0.0.1"
              />
              <Input
                value={String(node.port)}
                onChange={(e) => {
                  const copy = [...nodes];
                  copy[i] = {
                    ...copy[i],
                    port: parseInt(e.target.value, 10) || 6379,
                  };
                  setNodes(copy);
                }}
                type="number"
                className="flex-1 font-mono tabular-nums"
                placeholder="6379"
              />
              {nodes.length > 1 && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setNodes(nodes.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </div>
          ))}
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            setNodes([...nodes, { host: "127.0.0.1", port: 6379 }])
          }
        >
          <Plus className="size-3.5" />
          {t("connection.addNode")}
        </Button>
      </div>

      <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium">
            {t("connection.username")}
          </Label>
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <RedisPasswordField
          password={password}
          setPassword={setPassword}
          clearPassword={clearPassword}
          setClearPassword={setClearPassword}
          isEditing={isEditing}
          hasStoredPassword={hasStoredPassword}
          t={t}
          checkboxId="clear-redis-password-cluster"
        />
      </div>
    </>
  );
}

/** SSH 跳板链路列表 — 顺序即链路顺序，第一跳为入口，最后一跳为出口（→ Redis） */
function SshHopList({
  hops,
  onChange,
  defaultHop,
  t,
}: {
  hops: SshHop[];
  onChange: (hops: SshHop[]) => void;
  defaultHop: SshHop;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const updateHop = (index: number, patch: Partial<SshHop>) => {
    const copy = [...hops];
    copy[index] = { ...copy[index], ...patch };
    onChange(copy);
  };
  const removeHop = (index: number) => {
    onChange(hops.filter((_, j) => j !== index));
  };
  const moveHop = (from: number, to: number) => {
    if (to < 0 || to >= hops.length) return;
    const copy = [...hops];
    [copy[from], copy[to]] = [copy[to], copy[from]];
    onChange(copy);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* 链路提示：首跳 → 中转 → 出口 → Redis */}
      <div className="px-1 text-xs leading-relaxed text-muted-foreground">
        {t("connection.sshHopHint")}
      </div>
      {hops.map((hop, i) => (
        <HopCard
          key={i}
          index={i}
          total={hops.length}
          hop={hop}
          onPatch={(patch) => updateHop(i, patch)}
          onRemove={hops.length > 1 ? () => removeHop(i) : undefined}
          onMoveUp={i > 0 ? () => moveHop(i, i - 1) : undefined}
          onMoveDown={i < hops.length - 1 ? () => moveHop(i, i + 1) : undefined}
          t={t}
        />
      ))}
      <Button
        size="sm"
        variant="outline"
        onClick={() => onChange([...hops, { ...defaultHop }])}
        className="self-start"
      >
        <Plus className="size-3.5" />
        {t("connection.sshAddHop")}
      </Button>
    </div>
  );
}

/** 单个 SSH 跳板字段卡片 */
function HopCard({
  index,
  total,
  hop,
  onPatch,
  onRemove,
  onMoveUp,
  onMoveDown,
  t,
}: {
  index: number;
  total: number;
  hop: SshHop;
  onPatch: (patch: Partial<SshHop>) => void;
  onRemove?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const [isSshPasswordVisible, setIsSshPasswordVisible] = useState(false);
  const [isPassphraseVisible, setIsPassphraseVisible] = useState(false);

  // 标签：单跳=唯一跳板；多跳：第 1 跳=入口（直连）、最后一跳=出口（→ Redis）、中间=中转 #N
  const roleLabel =
    total === 1
      ? t("connection.sshHopOnly")
      : index === 0
        ? t("connection.sshHopEntry")
        : index === total - 1
          ? t("connection.sshHopExit")
          : t("connection.sshHopRelay", { n: index + 1 });

  const summary = hop.host
    ? `${hop.host}:${hop.port}`
    : t("connection.sshHopEmpty");

  return (
    <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13px] font-medium text-foreground shrink-0">
            #{index + 1} {roleLabel}
          </span>
          <span className="font-mono text-xs tabular-nums text-muted-foreground truncate">
            {summary}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {onMoveUp && (
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={onMoveUp}
              aria-label={t("connection.sshHopMoveUp")}
            >
              <ChevronUp className="size-3.5" />
            </Button>
          )}
          {onMoveDown && (
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={onMoveDown}
              aria-label={t("connection.sshHopMoveDown")}
            >
              <ChevronDown className="size-3.5" />
            </Button>
          )}
          {onRemove && (
            <Button
              size="icon-sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              onClick={onRemove}
              aria-label={t("connection.sshHopRemove")}
            >
              <Trash2 className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* host / port */}
      <div className="flex gap-2.5">
        <div className="space-y-1.5 flex-[3]">
          <Label className="text-[13px] font-medium">
            {t("connection.sshHost")}
          </Label>
          <Input
            value={hop.host}
            onChange={(e) => onPatch({ host: e.target.value })}
            className="font-mono"
            required
          />
        </div>
        <div className="space-y-1.5 flex-1">
          <Label className="text-[13px] font-medium">
            {t("connection.sshPort")}
          </Label>
          <Input
            value={String(hop.port)}
            onChange={(e) =>
              onPatch({ port: parseInt(e.target.value, 10) || 22 })
            }
            className="font-mono tabular-nums"
            type="number"
          />
        </div>
      </div>

      {/* username */}
      <div className="space-y-1.5">
        <Label className="text-[13px] font-medium">
          {t("connection.sshUsername")}
        </Label>
        <Input
          value={hop.username}
          onChange={(e) => onPatch({ username: e.target.value })}
          required
        />
      </div>

      {/* authType */}
      <div className="space-y-1.5">
        <Label className="text-[13px] font-medium">
          {t("connection.sshAuthType")}
        </Label>
        <Select
          value={hop.authType}
          onValueChange={(val) =>
            onPatch({ authType: val as "password" | "privateKey" })
          }
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="password">
              {t("connection.sshPassword")}
            </SelectItem>
            <SelectItem value="privateKey">
              {t("connection.sshPrivateKey")}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* password 或 keyPath + passphrase */}
      {hop.authType === "password" ? (
        <PasswordInput
          label={t("connection.sshPassword")}
          value={hop.password || ""}
          onValueChange={(value) => onPatch({ password: value })}
          isVisible={isSshPasswordVisible}
          onToggle={() => setIsSshPasswordVisible((v) => !v)}
        />
      ) : (
        <>
          <div className="space-y-1.5">
            <Label className="text-[13px] font-medium">
              {t("connection.sshKeyPath")}
            </Label>
            <Input
              value={hop.privateKeyPath || ""}
              onChange={(e) => onPatch({ privateKeyPath: e.target.value })}
              className="font-mono"
              placeholder="~/.ssh/id_rsa"
            />
          </div>
          <PasswordInput
            label={t("connection.sshPassphrase")}
            value={hop.passphrase || ""}
            onValueChange={(value) => onPatch({ passphrase: value })}
            isVisible={isPassphraseVisible}
            onToggle={() => setIsPassphraseVisible((v) => !v)}
          />
        </>
      )}
    </div>
  );
}
