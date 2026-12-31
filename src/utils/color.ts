export const COLOR_PALETTE = [
    { // 赤系
        client: '#FF0000',
        projects: ['#FFADAC', '#FF918E', '#FF6969', '#FF4D4D', '#FF2222', '#CE0000', '#8B0000', '#5C0000'],
    },
    { // オレンジ系
        client: '#FF7700',
        projects: ['#FFC796', '#FFB472', '#FFA353', '#FF9233', '#FF8113', '#D26200', '#AA4F00', '#753700'],
    },
    { // 黄系
        client: '#FFFF00',
        projects: ['#FFFFB0', '#FFFF7F', '#FFFF4A', '#FFFF18', '#CBCB00', '#9F9F00', '#757500', '#4E4E00'],
    },
    { // 緑系
        client: '#008000',
        projects: ['#B2FFB2', '#7FFF7F', '#43FF43', '#00FF00', '#00C600', '#009700', '#386C38', '#004800'],
    },
    { // 青系
        client: '#0000FF',
        projects: ['#D1D1FF', '#A0A0FF', '#7272FF', '#4444FF', '#2020FF', '#52C5FF', '#00AAFF', '#0070A8'],
    },
    { // ピンク系
        client: '#FF00EE',
        projects: ['#FFD6FC', '#FFB2FA', '#FF88F7', '#FF59F4', '#FF29F1', '#BC00AF', '#9A4695', '#82179F'],
    },
] as const

export const findUnusedColor = (paletteProjects:readonly string[], colors:string[]) => {
    const result = paletteProjects.find(color => !colors.includes(color))
    return result
}

type Rgb = [number, number, number]

const hexToRgb = (hex:string):Rgb => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
]

// h は 0〜360、s と l は 0〜1
const hslToHex = (h:number, s:number, l:number) => {
    const a = s * Math.min(l, 1 - l)
    const channel = (n:number) => {
        const k = (n + h / 30) % 12
        const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
        return Math.round(value * 255).toString(16).padStart(2, '0')
    }
    return `#${channel(0)}${channel(8)}${channel(4)}`.toUpperCase()
}

const getHue = (hex:string) => {
    const [r, g, b] = hexToRgb(hex)
    const max = Math.max(r, g, b)
    const diff = max - Math.min(r, g, b)
    if(diff === 0) return 0
    if(max === r) return ((g - b) / diff * 60 + 360) % 360
    if(max === g) return (b - r) / diff * 60 + 120
    return (r - g) / diff * 60 + 240
}

// 人の目の感じ方に近い色空間（OKLab）に変換する。色どうしの離れ具合を測るために使う
const toOklab = (hex:string) => {
    const [r, g, b] = hexToRgb(hex).map(v => {
        const c = v / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
}

const HUE_OFFSETS = [0, -5, 5, -10, 10]
const SATURATIONS = [1, 0.8, 0.6, 0.45]
const LIGHTNESSES = [0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85]

// 案件の色を自動で決める。まず固定の8色を使い、使い切ったら
// クライアントの色相の近くで、使用中のどの色からも一番離れた色を選ぶ
export const pickProjectColor = (clientColor:string, usedColors:string[]):string => {
    const used = usedColors.map(color => color.toUpperCase())
    const palette = COLOR_PALETTE.find(cp => cp.client === clientColor)
    const unused = findUnusedColor(palette?.projects ?? [], used)
    if(unused !== undefined) return unused

    const usedLabs = used.map(toOklab)
    const hue = getHue(clientColor)
    let best = clientColor
    let bestDistance = -1
    for(const offset of HUE_OFFSETS){
        for(const saturation of SATURATIONS){
            for(const lightness of LIGHTNESSES){
                const candidate = hslToHex((hue + offset + 360) % 360, saturation, lightness)
                const lab = toOklab(candidate)
                const distance = Math.min(...usedLabs.map(u => Math.hypot(u[0] - lab[0], u[1] - lab[1], u[2] - lab[2])))
                if(distance > bestDistance){
                    best = candidate
                    bestDistance = distance
                }
            }
        }
    }
    return best
}

// h は 0〜360、s と v は 0〜1。カラーピッカーの面（横が鮮やかさ、縦が明るさ）で使う
export type Hsv = { h: number, s: number, v: number }

export const isHexColor = (value:string) => /^#[0-9a-f]{6}$/i.test(value)

export const hexToHsv = (hex:string):Hsv => {
    if(!isHexColor(hex)) return { h : 0, s : 0, v : 0 }
    const rgb = hexToRgb(hex)
    const max = Math.max(...rgb)
    const min = Math.min(...rgb)
    return { h : getHue(hex), s : max === 0 ? 0 : (max - min) / max, v : max / 255 }
}

export const hsvToHex = ({h, s, v}:Hsv) => {
    const channel = (n:number) => {
        const k = (n + h / 60) % 6
        const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
        return Math.round(value * 255).toString(16).padStart(2, '0')
    }
    return `#${channel(5)}${channel(3)}${channel(1)}`.toUpperCase()
}
