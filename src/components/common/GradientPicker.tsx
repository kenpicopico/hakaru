import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { hexToHsv, hsvToHex, isHexColor, type Hsv } from '../../utils/color'

// EyeDropper は TypeScript の標準の型にまだ無いので、使う分だけ定義する
type EyeDropperConstructor = new () => { open: () => Promise<{ sRGBHex: string }> }

export type GradientPickerProps = {
    color : string
    previousColor : string | undefined
    style : CSSProperties
    onChange : (color:string) => void
    onUndo : () => void
}

const clamp = (value:number) => Math.min(1, Math.max(0, value))

export function GradientPicker({color, previousColor, style, onChange, onUndo}:GradientPickerProps){
    // 白・黒・グレーを選んでも色相のつまみが動かないよう、HSV は自分で持っておく
    const [ hsv, setHsv ] = useState<Hsv>(() => hexToHsv(color))
    const [ hexText, setHexText ] = useState<string>(color.toUpperCase())

    const applyHsv = (next:Hsv) => {
        const hex = hsvToHex(next)
        setHsv(next)
        setHexText(hex)
        onChange(hex)
    }

    const showHex = (hex:string) => {
        setHsv(hexToHsv(hex))
        setHexText(hex.toUpperCase())
    }

    const pickFromArea = (e:PointerEvent<HTMLDivElement>) => {
        const rect = e.currentTarget.getBoundingClientRect()
        applyHsv({
            h : hsv.h,
            s : clamp((e.clientX - rect.left) / rect.width),
            v : 1 - clamp((e.clientY - rect.top) / rect.height),
        })
    }

    const handleAreaKeyDown = (e:KeyboardEvent) => {
        const moves: Record<string, [number, number]> = {
            ArrowLeft : [-0.02, 0], ArrowRight : [0.02, 0], ArrowUp : [0, 0.02], ArrowDown : [0, -0.02],
        }
        const move = moves[e.key]
        if(move === undefined) return
        e.preventDefault()
        applyHsv({ h : hsv.h, s : clamp(hsv.s + move[0]), v : clamp(hsv.v + move[1]) })
    }

    const handleHexChange = (text:string) => {
        setHexText(text)
        const hex = text.startsWith('#') ? text : `#${text}`
        if(!isHexColor(hex)) return
        setHsv(hexToHsv(hex))
        onChange(hex.toUpperCase())
    }

    const EyeDropper = (window as { EyeDropper?: EyeDropperConstructor }).EyeDropper
    const handleEyeDropper = async () => {
        if(EyeDropper === undefined) return
        try{
            const { sRGBHex } = await new EyeDropper().open()
            showHex(sRGBHex)
            onChange(sRGBHex.toUpperCase())
        } catch {
            // Esc でキャンセルされたときは何もしない
        }
    }

    const handleUndo = () => {
        if(previousColor === undefined) return
        showHex(previousColor)
        onUndo()
    }

    return (
        <div className='c-picker js-palette' style={style}>
            <div
                className='c-picker__area'
                style={{ backgroundColor : `hsl(${hsv.h} 100% 50%)` }}
                tabIndex={0}
                role='group'
                aria-label='鮮やかさと明るさ（矢印キーで調整）'
                onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    pickFromArea(e)
                }}
                onPointerMove={(e) => {
                    if(e.currentTarget.hasPointerCapture(e.pointerId)) pickFromArea(e)
                }}
                onKeyDown={handleAreaKeyDown}
            >
                <span className='c-picker__thumb' style={{ left : `${hsv.s * 100}%`, top : `${(1 - hsv.v) * 100}%`, background : hsvToHex(hsv) }} />
            </div>
            <input
                className='c-picker__hue'
                type='range'
                min={0}
                max={359}
                aria-label='色相'
                value={Math.round(hsv.h)}
                onChange={(e) => applyHsv({...hsv, h : Number(e.target.value)})}
            />
            <div className='c-picker__row'>
                <span className='c-picker__preview' style={{ background : color }} />
                <input
                    className='c-picker__hex'
                    type='text'
                    aria-label='カラーコード'
                    maxLength={7}
                    value={hexText}
                    onChange={(e) => handleHexChange(e.target.value)}
                    onBlur={() => setHexText(color.toUpperCase())}
                />
                {EyeDropper !== undefined && (
                    <button type='button' className='c-picker__button' onClick={handleEyeDropper}>スポイト</button>
                )}
            </div>
            <button type='button' className='c-picker__button c-picker__undo' onClick={handleUndo} disabled={previousColor === undefined}>
                <img src="./images/icon_undo.svg" alt="" />元に戻す
                {previousColor !== undefined && <span className='c-picker__preview' style={{ background : previousColor }} />}
            </button>
        </div>
    )
}
