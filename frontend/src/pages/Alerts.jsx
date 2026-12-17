import { Activity, AlertTriangle, ArrowUpRight, Clock3, Eye, Flame, MapPin, Mountain, ShieldCheck, Trash2, TrendingUp, Waves } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { formatDate } from "@/utils/Helpers";
import { useAlerts } from "@/store/useAlerts";
import { Button } from "@/components/ui/button";
import { useUser } from "@/store/useUser";
import { deleteAlert } from "@/api/alertApi";
import { toast } from "sonner";
import { useState } from "react";
import DeleteConfirmDialog from "@/components/shared/ConfirmDialog";
import FilterModal from "@/components/shared/FilterModal";

export default function Alerts() {
    const [filters, setFilters] = useState({ disasterType: [], severity: 'all' });
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
    const [selectedAlertId, setSelectedAlertId] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const alerts = useAlerts((state) => state.alerts)
    const user = useUser((state) => state.user)
    const admin = user?.role === "admin" ? true : false;

    const STATUS_STYLE = {
        Active: {
            label: "Active",
            badgeClass: "border-red-300/40 bg-red-950/85 text-red-200 shadow-lg shadow-black/20 backdrop-blur-md",
            accent: "bg-red-300",
        },

        Resolved: {
            label: "Resolved",
            badgeClass: "border-green-300/40 bg-green-950/85 text-green-400 shadow-lg shadow-black/20 backdrop-blur-md",
            accent: "bg-green-600",
        },

        false_alarm: {
            label: "False Alarm",
            badgeClass: "border-slate-300/30 bg-slate-950/85 text-slate-200 shadow-lg shadow-black/20 backdrop-blur-md",
            accent: "bg-slate-300",
        },
    };

    const SEVERITY_STYLE = {
        critical: {
            label: "Critical",
            color: "bg-destructive",
            text: "text-destructive",
        },

        high: {
            label: "High",
            color: "bg-amber-400",
            text: "text-amber-300",
        },

        medium: {
            label: "Medium",
            color: "bg-muted-foreground",
            text: "text-muted-foreground",
        },
    };

    const DISASTER_ICON = {
        earthquake: {
            icon: Activity,
            iconColor: 'text-violet-400',
        },

        landslide: {
            icon: Mountain,
            iconColor: 'text-amber-400',
        },
        flood: {
            icon: Waves,
            iconColor: 'text-cyan-400',
        },

        wildfire: {
            icon: Flame,
            iconColor: 'text-orange-400',
        }
    };

    const filteredAlerts = alerts.filter((alert) => {
        const matchesDisasterTypes = filters.disasterType.length === 0 || filters.disasterType.includes(alert.disasterType)
        const matchesSeverity = filters.severity === 'all' || filters.severity.includes(alert.severity);
        return matchesDisasterTypes && matchesSeverity
    });

    const activeAlertCount = alerts.filter((alert) => alert.status === "Active").length;

    const AlertState = [
        {
            name: "Total Alerts",
            length: filteredAlerts.length,
            severity: 'all',
            icon: AlertTriangle,
            iconClass: "text-primary"
        },

        {
            name: "Critical Alerts",
            severity: 'critical',
            length: filteredAlerts.filter((alert) => alert.severity === 'critical').length,
            icon: AlertTriangle,
            iconClass: "text-destructive animate-pulse"
        },

        {
            name: "High Priority Alerts",
            severity: 'high',
            length: filteredAlerts.filter((alert) => alert.severity === 'high').length,
            icon: TrendingUp,
            iconClass: "text-amber-300"
        },

        {
            name: "Average Confidence",
            length: `${((filteredAlerts.length
                ? filteredAlerts.reduce((total, alert) => total + alert.confidence, 0) / filteredAlerts.length
                : 0) * 100).toFixed(1)}%`,
            icon: Eye,
            iconClass: "text-emerald-300"
        },
    ];

    function ConfidenceMeter({ value }) {
        const tone = value >= 75 ? "bg-emerald-400" : value >= 45 ? "bg-amber-400" : "bg-destructive";

        return (
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"> Confidence </span>
                    <span className="text-xs font-semibold tabular-nums text-foreground"> {value}% </span>
                </div>

                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                        role="progressbar"
                        aria-label={`Confidence ${value}%`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Number(value)}
                        className={`h-full rounded-full transition-all duration-500 ${tone}`}
                        style={{ width: `${value}%` }}
                    />
                </div>
            </div>
        );
    };

    const handleDelete = async () => {
        try {

            setIsDeleting(true)
            await deleteAlert(selectedAlertId);

            setDeleteDialogOpen(false)
            setSelectedAlertId(null)

            toast.success(`Alert Deleted Successfully`);

        } catch (error) {
            console.error('Alert Deleting Error: ', error)

        } finally {
            setIsDeleting(false)
        }
    };

    return (
        <div className="min-h-full flex-1 bg-background p-6">
            <div className="flex flex-col justify-between xl:flex-row xl:items-center">

                <div className="flex items-center gap-2 mb-5">
                    <div className="flex items-center justify-center h-11 w-11 rounded-md bg-primary/10 ring-1 ring-primary/20">
                        <AlertTriangle className="h-7 w-7 text-destructive" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight leading-tight"> Alerts </h1>
                        <p className="text-sm text-muted-foreground lg:text-base">
                            Monitor and review active disaster alerts
                        </p>
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-2 xl:mt-0">
                    <div className="flex items-center gap-2 cursor-pointer rounded-lg border border-border bg-card w-full sm:w-auto">
                        <FilterModal filters={filters} onApply={setFilters} onReset={() => setFilters({ disasterType: [], severity: 'all' })} />
                    </div>
                </div>
            </div>

            <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {AlertState.map((item) => {
                    const Icon = item.icon;

                    return (
                        <Card key={item.name} role="group" aria-label={item.name} className="cursor-pointer border-border bg-card shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
                            <CardContent onClick={() => setFilters({ disasterType: [], severity: item.severity })} className="flex items-center justify-between px-6 py-1">
                                <div>
                                    <p className="text-sm font-medium text-muted-foreground"> {item.name} </p>
                                    <p className="mt-1 text-2xl font-bold tracking-tight text-foreground"> {item.length} </p>
                                </div>

                                <div className={`flex h-11 w-11 items-center justify-center rounded shrink-0`}>
                                    <Icon className={`h-8 w-8 ${item.iconClass}`} />
                                </div>
                            </CardContent>
                        </Card>
                    );
                })}

            </div>

            <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold"> Recent Disaster Alerts </h2>
                    <p className="text-sm text-muted-foreground"> Latest reports requiring attention </p>
                </div>

                <Badge variant="outline" className="self-start sm:self-auto border-primary/25 bg-primary/10 text-primary"> {activeAlertCount} Active </Badge>
            </div>

            <Separator className="mt-4 mb-4" />

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filteredAlerts.map((data) => {
                    const statusStyle = STATUS_STYLE[data.status] ?? STATUS_STYLE.Active;

                    const severityStyle = SEVERITY_STYLE[data.severity] ?? SEVERITY_STYLE.medium;

                    const disasterIcon = DISASTER_ICON[data.disasterType] ?? { icon: AlertTriangle, iconColor: 'text-muted-foreground' };

                    const imageUrl = data.media?.[0]?.url;

                    return (

                        <Card key={data._id} role="article" aria-label={data.title} className="group overflow-hidden border-border/70 bg-card p-0 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl hover:shadow-primary/5">
                            <div className="relative h-44 overflow-hidden cursor-pointer">
                                {imageUrl ? (
                                    <img src={imageUrl} alt={data.title || "Alert Image"} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center bg-muted">
                                        <ShieldCheck className="h-10 w-10 text-muted-foreground" />
                                    </div>
                                )}

                                <div className="absolute inset-0 bg-linear-to-t  from-slate-950/75  via-slate-950/10 to-transparent" />

                                <div className="max-w-[55%] absolute left-4 top-4 flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/60 px-3 py-1.5 text-white shadow-sm backdrop-blur-md">
                                    <disasterIcon.icon className={`h-3.5 w-3.5 ${disasterIcon.iconColor} shrink-0`} />
                                    <span className="truncate text-xs font-semibold"> {data.disasterType}</span>
                                </div>

                                <Badge variant="outline" className={`absolute right-4 top-4 rounded-full border px-2.5 py-3 backdrop-blur-md ${statusStyle.badgeClass}`}>
                                    <span className={`mr-0.5 h-2 w-2 rounded-full ${statusStyle.accent}`} /> {statusStyle.label}
                                </Badge>

                                <div className="absolute bottom-4 left-4 right-4 flex items-center gap-1.5 text-xs font-medium text-white">
                                    <MapPin className="h-5 w-5 text-primary shrink-0" />
                                    <span>  {data.location?.address || "location Unavailable"} </span>
                                </div>
                            </div>

                            <CardContent className="space-y-4 p-5">
                                <div className="flex items-center gap-2">
                                    <span className={`h-2 w-2 shrink-0 rounded-full ${severityStyle.color}`} />
                                    <span className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${severityStyle.text}`}>
                                        {severityStyle.label} Priority
                                    </span>
                                </div>

                                <h3 className="line-clamp-2 text-[17px] font-semibold leading-snug tracking-tight text-card-foreground">
                                    {data.title}
                                </h3>
                                <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground"> {data.description} </p>

                                <ConfidenceMeter value={(data.confidence * 100).toFixed(2)} />

                                <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-4">
                                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                                        <span> Reports: {data.sourceCount} </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <Clock3 className="h-3.5 w-3.5 shrink-0" />
                                        <span> Created: {formatDate(data.createdAt)} </span>
                                    </div>
                                </div>
                            </CardContent>

                            <CardFooter className="justify-between border-t border-border/70 bg-muted/10 px-5 py-3">
                                <Button variant="ghost" className="h-8 gap-1.5 px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary cursor-pointer">
                                    View Details
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                </Button>
                                {admin && (
                                    <Button aria-label={`Delete ${data.title}`} variant="ghost"
                                        className="ml-auto items-center h-8 gap-1 px-2 text-xs font-medium text-red-400 transition-colors hover:bg-red-500/20 hover:text-destructive cursor-pointer"
                                        onClick={() => {
                                            setSelectedAlertId(data._id)
                                            setDeleteDialogOpen(true);
                                        }}>
                                        <Trash2 className="h-4 w-4" />
                                        <span> Delete </span>
                                    </Button>
                                )}
                            </CardFooter>
                        </Card>
                    );
                })}
            </div>
            <DeleteConfirmDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen} onConfirm={handleDelete} loading={isDeleting} itemName="ALERT" />
        </div >
    );
}