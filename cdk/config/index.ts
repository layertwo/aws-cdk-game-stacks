export type ServiceType = "EC2" | "Fargate";
export type PortType = "tcp" | "udp";

export interface GamePort {
  readonly number: number;
  readonly portType: PortType;
}

export interface GamePropertiesProps {
  name: string;
  containerImage: string;
  containerPath: string;
  serviceType?: ServiceType;
  ports?: GamePort[];
  environment?: Record<string, string>;
  domainName?: string;
  hostedZoneId?: string;
  hostname?: string;
  autoStart?: boolean;
  startTime?: string;
  stopTime?: string;
  enabled?: boolean;
  instanceType?: string;
  instanceConnect?: boolean;
  maxMibMemory?: number;
  webhookEnabled?: boolean;
  idleShutdownMinutes?: number;
}

export class GameProperties implements GamePropertiesProps {
  readonly name: string;
  readonly containerImage: string;
  readonly containerPath: string;
  readonly serviceType: ServiceType;
  readonly ports: GamePort[];
  readonly environment?: Record<string, string>;
  readonly domainName?: string;
  readonly hostedZoneId?: string;
  readonly hostname?: string;
  readonly autoStart: boolean;
  readonly startTime?: string;
  readonly stopTime?: string;
  readonly enabled: boolean;
  readonly instanceType: string;
  readonly instanceConnect: boolean;
  readonly maxMibMemory: number;
  readonly webhookEnabled: boolean;
  readonly idleShutdownMinutes: number;

  constructor(props: GamePropertiesProps) {
    this.name = props.name;
    this.containerImage = props.containerImage;
    this.containerPath = props.containerPath;
    this.serviceType = props.serviceType ?? "EC2";
    this.ports = props.ports ?? [];
    this.environment = props.environment;
    this.domainName = props.domainName;
    this.hostedZoneId = props.hostedZoneId;
    this.hostname = props.hostname;
    this.autoStart = props.autoStart ?? false;
    this.startTime = props.startTime;
    this.stopTime = props.stopTime;
    this.enabled = props.enabled ?? true;
    this.instanceType = props.instanceType ?? "t3a.large";
    this.instanceConnect = props.instanceConnect ?? false;
    this.maxMibMemory = props.maxMibMemory ?? 3072;
    this.webhookEnabled = props.webhookEnabled ?? false;
    this.idleShutdownMinutes = props.idleShutdownMinutes ?? 20;
  }
}
