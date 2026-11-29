import { GameProperties } from "./index";
import { MINECRAFT_IMAGE } from "./images";

const MC_VERSION = "1.21.11";
const ESSENTIALS_VER = "2.21.2";
const VOXEL_SNIPER_VER = "8.14.0";
const MV_CORE = "5.5.3";
const MV_INV = "5.3.2";

const MODS: string[] = [
  // Essentials
  `https://github.com/EssentialsX/Essentials/releases/download/${ESSENTIALS_VER}/EssentialsX-${ESSENTIALS_VER}.jar`,
  `https://github.com/EssentialsX/Essentials/releases/download/${ESSENTIALS_VER}/EssentialsXChat-${ESSENTIALS_VER}.jar`,
  `https://github.com/EssentialsX/Essentials/releases/download/${ESSENTIALS_VER}/EssentialsXSpawn-${ESSENTIALS_VER}.jar`,
  // World Management
  `https://github.com/KevinDaGame/VoxelSniper-Reimagined/releases/download/v${VOXEL_SNIPER_VER}/voxelsniper-${VOXEL_SNIPER_VER}-spigot.jar`,
  "https://cdn.modrinth.com/data/1u6JkXh5/versions/JUWRHdru/worldedit-bukkit-7.4.1.jar",
  "https://cdn.modrinth.com/data/DKY9btbd/versions/EZl3moba/worldguard-bukkit-7.0.16.jar",
  "https://github.com/layertwo/WeatherMan/releases/download/2.0.0/WeatherMan-2.0.0.jar",
  "https://github.com/layertwo/SpigotPing/releases/download/2.7.0/SpigotPing-2.7.0.jar",
  // Multiverse
  `https://github.com/Multiverse/Multiverse-Core/releases/download/${MV_CORE}/multiverse-core-${MV_CORE}.jar`,
  `https://github.com/Multiverse/Multiverse-Inventories/releases/download/${MV_INV}/multiverse-inventories-${MV_INV}.jar`,
  // Permissions
  "https://download.luckperms.net/1626/bukkit/loader/LuckPerms-Bukkit-5.5.38.jar",
  "https://mediafilez.forgecdn.net/files/3007/470/Vault.jar",
  // Transportation
  "https://ci.mg-dev.eu/job/TrainCarts/1686/artifact/build/TrainCarts-1.21.11-v2-1686.jar",
  "https://ci.mg-dev.eu/job/BKCommonLib/1957/artifact/build/BKCommonLib-1.21.11-v1-1957.jar",
  // World viewing
  "https://github.com/DecentSoftware-eu/DecentHolograms/releases/download/2.9.9/DecentHolograms-2.9.9.jar",
  // Monitoring - AWS
  "https://github.com/layertwo/Spigot-Cloudwatch/releases/download/v1.5.0/CloudWatch-1.5.0.jar",
];

export const MAX_MEMORY = 8192;

export const MINECRAFT_PROPS = new GameProperties({
  name: "Minecraft",
  containerImage: MINECRAFT_IMAGE,
  containerPath: "/data",
  serviceType: "Fargate",
  ports: [{ portType: "tcp", number: 25565 }],
  environment: {
    TYPE: "PAPER",
    EULA: "TRUE",
    VERSION: MC_VERSION,
    MAX_MEMORY: `${MAX_MEMORY}M`,
    MAX_TICK_TIME: "60000",
    MODS: MODS.join(","),
    REMOVE_OLD_MODS: "TRUE",
    REMOVE_OLD_MODS_INCLUDE: "*.jar",
    REMOVE_OLD_MODS_EXCLUDE: "",
    REMOVE_OLD_MODS_DEPTH: "1",
    ENABLE_QUERY: "false",
    MAX_WORLD_SIZE: "10000",
    MAX_PLAYERS: "10",
    SNOOPER_ENABLED: "FALSE",
    ENABLE_ROLLING_LOGS: "TRUE",
    USE_AIKAR_FLAGS: "TRUE",
    USE_FLARE_FLAGS: "FALSE",
    SPIGOT_CLOUDWATCH_SERVER: "minecraft",
  },
  autoStart: false,
  startTime: "0 23 * * FRI", // Friday 3PM PST
  stopTime: "0 6 * * MON", // Sunday 10PM PST
  domainName: "g.layertwo.dev",
  hostedZoneId: "Z09871391DBKPQ6VVS5KY",
  instanceType: "t4g.large",
  instanceConnect: false,
  maxMibMemory: MAX_MEMORY,
  webhookEnabled: true,
  idleShutdownMinutes: 10,
});
