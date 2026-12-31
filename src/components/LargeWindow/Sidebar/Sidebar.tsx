import './Sidebar.scss'
import { type ActiveTab } from '../LargeWindow'
import { useClientContext } from '../../../contexts/ClientContext'
import { useProjectContext, type Project } from "../../../contexts/ProjectContext"
import { useSelectionContext } from '../../../contexts/SelectionContext'
import { useEffect, useState, useRef } from 'react'
import { DeleteConfirmModal } from './DeleteConfirmModal/DeleteConfirmModal'
import { WarningPopup } from '../../common/WarningPopup'
import { COLOR_PALETTE, pickProjectColor } from '../../../utils/color'
import { ColorPalette } from '../../common/ColorPalette'
import { GradientPicker } from '../../common/GradientPicker'
import { useTrackingDisplay } from '../../../hooks/useTrackingDisplay'
import { formatElapsedTime } from '../../../utils/time'
import { useTrackingContext } from '../../../contexts/TrackingContext'

type SidebarProps = {
    activeTab : ActiveTab
    setActiveTab : (tab:ActiveTab) => void
    viewingProjectId : number | null
    setViewingProjectId : (id:number | null) => void
}

export type DeleteTarget = 
    | { type : 'client', id : number, name : string}
    | { type : 'project', id : number, name : string}
    | null

type SidebarWarning = 'CLIENT_LIMIT' | 'WARNING_TRACKING_ACTIVE_DELETE' | 'WARNING_TRACKING_ACTIVE_COMPLETE' | 'LAST_ACTIVE_PROJECT'
const SIDEBAR_WARNING_MESSAGES: Record<SidebarWarning, string> = {
    CLIENT_LIMIT: '※クライアントは6件まで登録できます。',
    WARNING_TRACKING_ACTIVE_DELETE : '※削除を行う前にトラッキングを終了してください。',
    WARNING_TRACKING_ACTIVE_COMPLETE : '※完了にする前にトラッキングを終了してください。',
    LAST_ACTIVE_PROJECT : '※進行中の案件が1件だけのため、完了にできません。'
}

// ピッカーを画面内に収めるための、おおよその高さと余白（px）
const PICKER_HEIGHT = 275
const PICKER_MARGIN = 8

export function Sidebar({activeTab,setActiveTab,viewingProjectId,setViewingProjectId}:SidebarProps){
    const { clients, addClient, renameClient, deleteClient, changeClientColor } = useClientContext()
    const { projects, addProject, renameProject, deleteProject, changeProjectColor, updateProjectColor, setProjectCompleted } = useProjectContext()
    const { projectId, selectProject } = useSelectionContext()
    const { statusLabel, statusClass, buttonLabel, buttonIcon, buttonAction, showWarning, elapsedSeconds } = useTrackingDisplay()
    const { currentSegment, startTracking } = useTrackingContext()

    const [ editingClientId, setEditingClientId ] = useState<number | null>(null)
    const [ editingProjectId, setEditingProjectId ] = useState<number | null>(null)
    const [ newClientName, setNewClientName ] = useState<string>('')
    const [ newProjectName, setNewProjectName ] = useState<string>('')
    const [ isComposing, setIsComposing ] = useState<boolean>(false)
    const clientInputRef = useRef<HTMLInputElement>(null)
    const projectInputRef = useRef<HTMLInputElement>(null)
    const [ deleteTarget, setDeleteTarget ] = useState<DeleteTarget>(null)
    const [ warning, setWarning ] = useState<SidebarWarning | null>(null)
    // 案件ごとの「1つ前の色」。「元に戻す」で今の色と入れ替える（ピッカーを閉じても残る）
    const [ previousColors, setPreviousColors ] = useState<Record<number, string>>({})
    // baseColor はピッカーを開いた時点（または元に戻した時点）の色。次に色を変えると「1つ前の色」になる
    const [ picker, setPicker ] = useState<{ projectId:number, baseColor:string, left:number, top:number } | null>(null)
    // 「完了した案件」を開いているクライアントのID（最初はすべて閉じておく）
    const [ openCompletedClientIds, setOpenCompletedClientIds ] = useState<number[]>([])
    const [ openPaletteClientId, setOpenPaletteClientId] = useState<number | null>(null)


    const handleAddClient = () => {
        const alphabets = [ 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z']

        let newClientName = ''
        for(let i = 0; i < alphabets.length; i++){
            const candidateName = `クライアント${alphabets[i]}`
            const exists = clients.find((client) => client.name === candidateName)
            if(!exists){
                newClientName = candidateName
                break
            }
        }
        const added = addClient(newClientName)
        if (added === null) {
            setWarning('CLIENT_LIMIT')
            return
        }
        handleAddProject(added.id, added.color)
    }

    const handleAddProject = (id:number, clientColor:string) => {
        const alphabets = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

        // 案件A〜案件Z を使い切ったら、案件A2〜案件Z2、案件A3… と続ける
        let newProjectName = ''
        for(let i = 0; newProjectName === ''; i++){
            const round = Math.floor(i / alphabets.length) + 1
            const candidateName = `案件${alphabets[i % alphabets.length]}${round === 1 ? '' : round}`
            if(!projects.some((project) => project.name === candidateName)){
                newProjectName = candidateName
            }
        }

        const usedColors = projects.filter(p => p.clientId === id).map(p => p.color)
        addProject(newProjectName,id,pickProjectColor(clientColor, usedColors))
    }

    const handleTogglePicker = (id:number, color:string, target:HTMLElement) => {
        setOpenPaletteClientId(null)
        if(picker?.projectId === id){
            setPicker(null)
            return
        }
        // 下に入りきらないときは、色の丸の上側に出す
        const rect = target.getBoundingClientRect()
        const below = rect.bottom + PICKER_MARGIN
        const top = below + PICKER_HEIGHT <= window.innerHeight
            ? below
            : Math.max(PICKER_MARGIN, rect.top - PICKER_MARGIN - PICKER_HEIGHT)
        setPicker({ projectId : id, baseColor : color, left : rect.left, top })
    }

    // ドラッグ中は何度も呼ばれるので、直前の色ではなく baseColor を「1つ前の色」にする
    const handleChangeProjectColor = (id:number, baseColor:string, color:string) => {
        setPreviousColors(prev => ({...prev, [id]: baseColor}))
        updateProjectColor(id,color)
    }

    // 今の色と1つ前の色を入れ替える。もう一度押すと、戻す前の色になる
    const handleUndoProjectColor = (id:number, currentColor:string) => {
        const previousColor = previousColors[id]
        if(previousColor === undefined) return
        updateProjectColor(id,previousColor)
        setPreviousColors(prev => ({...prev, [id]: currentColor}))
        setPicker(prev => prev && {...prev, baseColor : previousColor})
    }

    const handleToggleCompleted = (clientId:number) => {
        setOpenCompletedClientIds(prev => (
            prev.includes(clientId) ? prev.filter(id => id !== clientId) : [...prev, clientId]
        ))
    }

    const handleToggleProjectCompleted = (project:Project) => {
        if(project.isCompleted){
            setProjectCompleted(project.id,false)
            return
        }
        // アイドル中も currentSegment に案件が残っているので、null のときだけ完了にできる
        if(currentSegment !== null){
            setWarning('WARNING_TRACKING_ACTIVE_COMPLETE')
            return
        }
        // START する対象がなくならないよう、進行中の案件を最低1件は残す
        if(projects.filter(p => !p.isCompleted).length <= 1){
            setWarning('LAST_ACTIVE_PROJECT')
            return
        }
        setProjectCompleted(project.id,true)
    }

    const handleToggleProjectId = (clientProjectId:number) => {
        setActiveTab('projectDetail')
        setViewingProjectId(clientProjectId)
    }

    //クライアント名編集
    const handleStartEditClient = (e:React.MouseEvent,id:number,name:string) => {
        e.stopPropagation()
        handleConfirmProjectRename()
        setEditingClientId(id)
        setNewClientName(name)
    }
    const handleConfirmClientRename = () => {
        if(editingClientId !== null){
            renameClient(editingClientId,newClientName)
            setEditingClientId(null)
        }
    }

    // リスナーは1回だけ登録し、クリック時は ref 経由で最新の確定処理を呼ぶ
    const confirmClientRenameRef = useRef(handleConfirmClientRename)
    useEffect(() => {
        confirmClientRenameRef.current = handleConfirmClientRename
    })

    useEffect(() => {
        const handleClientClickOutside = () => {
            confirmClientRenameRef.current()
        }
        document.addEventListener('click',handleClientClickOutside)
        return () => {
            document.removeEventListener('click',handleClientClickOutside)
        }
    },[])

    useEffect(() => {
        if( editingClientId !== null && clientInputRef.current){
            clientInputRef.current.select()
        }
    },[editingClientId])


    //案件名編集
    const handleStartEditProject = (e:React.MouseEvent,id:number,name:string) => {
        e.stopPropagation()
        handleConfirmClientRename()
        setEditingProjectId(id)
        setNewProjectName(name)
    }

    const handleConfirmProjectRename = () => {
        if(editingProjectId !== null){
            renameProject(editingProjectId,newProjectName)
            setEditingProjectId(null)
        }
    }

    // リスナーは1回だけ登録し、クリック時は ref 経由で最新の確定処理を呼ぶ
    const confirmProjectRenameRef = useRef(handleConfirmProjectRename)
    useEffect(() => {
        confirmProjectRenameRef.current = handleConfirmProjectRename
    })

    useEffect(() => {
        const handleProjectClickOutside = () => {
            confirmProjectRenameRef.current()
        }
        document.addEventListener('click',handleProjectClickOutside)
        return () => {
            document.removeEventListener('click',handleProjectClickOutside)
        }
    },[])

    useEffect(() => {
        if( editingProjectId !== null && projectInputRef.current){
            projectInputRef.current.select()
        }
    },[editingProjectId])

    //クライアント削除
    const handleDeleteClient = (id:number) => {
        const targetProjectsIds = projects.filter(project => project.clientId === id).map(p => p.id)
        deleteProject(targetProjectsIds)
        deleteClient(id)
    }

    const handleTogglePalette = (id:number) => {
        setOpenPaletteClientId(openPaletteClientId === id ? null : id)
        setPicker(null)
    }
    const clientPalette = COLOR_PALETTE.map(cp => cp.client)

    useEffect(() => {
        const handleOutside = (e:MouseEvent) => {
            const target = e.target as HTMLElement
            if(target.closest('.js-palette')) return
            setOpenPaletteClientId(null)
            setPicker(null)
        }
        const handleEscape = (e:KeyboardEvent) => {
            if(e.key === 'Escape') setPicker(null)
        }
        document.addEventListener('mousedown', handleOutside)
        document.addEventListener('keydown', handleEscape)
        return () => {
            document.removeEventListener('mousedown', handleOutside)
            document.removeEventListener('keydown', handleEscape)
        }
    },[])

    // 案件の行。進行中の一覧と「完了した案件」の中の両方で使う
    const renderProject = (clientProject:Project) => (
        <div key={clientProject.id} className={`p-sidebar__project ${ clientProject.isCompleted ? 'is-completed' : ''}`}>
            <button 
                onClick={() => handleToggleProjectId(clientProject.id)} className={`btn ${ clientProject.id === viewingProjectId && activeTab === 'projectDetail' ? 'is-selected' : '' } ${ editingProjectId === clientProject.id ? 'is-edit' : ''}`}
            >
                <img
                    style={{ visibility : clientProject.id === projectId ? 'visible' : 'hidden'}}
                    className='pin'
                    src='./images/icon_pin.svg'
                />
                <span
                    className='color js-palette'
                    style={{background : clientProject.color}}
                    onClick={(e) => {
                        e.stopPropagation()
                        handleTogglePicker(clientProject.id,clientProject.color,e.currentTarget)
                    }}
                />
                {editingProjectId === clientProject.id ? (
                    <input
                        className='name'
                        type="text"
                        ref={projectInputRef}
                        value={newProjectName}
                        onChange={(e) => setNewProjectName(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                            if(!isComposing && e.key === 'Enter'){
                                handleConfirmProjectRename()
                            }
                        }}
                        onCompositionStart={() => setIsComposing(true)}
                        onCompositionEnd={() => setIsComposing(false)}
                    />
                ): (
                    <span className='name' onDoubleClick={(e) => handleStartEditProject(e,clientProject.id,clientProject.name)}>{clientProject.name}</span>
                )}
                <div className='p-sidebar__project-edits'>
                    {!clientProject.isCompleted && clientProject.id !== projectId && (
                        <button 
                            className='c-tooltip' 
                            data-tooltip="デフォルトに設定" 
                            onClick={(e) => {
                                e.stopPropagation()
                                selectProject(clientProject.id)
                                if(currentSegment !== null){
                                    startTracking(clientProject.id)
                                }
                            }}>
                            <img src="./images/icon_pin.svg" alt="" />
                        </button>
                    )}
                    <button
                        className='c-tooltip'
                        data-tooltip={clientProject.isCompleted ? '進行中に戻す' : '完了にする'}
                        onClick={(e) => {
                            e.stopPropagation()
                            handleToggleProjectCompleted(clientProject)
                        }}>
                        <img src={clientProject.isCompleted ? './images/icon_undo.svg' : './images/icon_complete.svg'} alt="" />
                    </button>
                    <button className='c-tooltip' data-tooltip="名前の編集" onClick={(e) =>handleStartEditProject(e,clientProject.id,clientProject.name)}><img src="./images/icon_edit.svg" alt="" /></button>
                    <button 
                        className='c-tooltip' 
                        data-tooltip="削除" 
                        onClick={() => {
                            // アイドル中も currentSegment に案件が残っているので、null のときだけ削除できる
                            if(currentSegment === null){
                                setDeleteTarget({ type : 'project', id : clientProject.id, name : clientProject.name })
                            } else {
                                setWarning('WARNING_TRACKING_ACTIVE_DELETE')
                            }
                        }}>
                        <img src="./images/icon_delete_white.svg" alt="" />
                    </button>
                </div>
            </button>
        </div>
    )

    const pickerProject = projects.find(p => p.id === picker?.projectId)

    return (
        <div className="p-sidebar">
            <button className={`p-sidebar__button ${ activeTab === 'today' ? 'is-selected' : ''}`} onClick={() => setActiveTab('today')}>今日の記録</button>
            <button className={`p-sidebar__button ${ activeTab === 'stats' ? 'is-selected' : ''}`} onClick={() => setActiveTab('stats')}>統計</button>

            <div className='p-sidebar__clients'>
                {clients.map((client) => {
                    const clientsProjects = projects.filter((project) => project.clientId === client.id)
                    const activeProjects = clientsProjects.filter(p => !p.isCompleted)
                    const completedProjects = clientsProjects.filter(p => p.isCompleted)
                    const isCompletedOpen = openCompletedClientIds.includes(client.id)
                    const otherClientColors = clients.filter(c => c.id !== client.id).map(c => c.color)
                    return (
                        <div key={client.id}>
                            <p className={`p-sidebar__client-name ${ editingClientId === client.id ? 'is-edit' : ''}`}>
                                <button className='js-palette' onClick={() => handleTogglePalette(client.id)}>
                                    <span className='color' style={{ background : client.color }} />
                                </button>
                                {openPaletteClientId === client.id && (
                                    <ColorPalette 
                                        palette={clientPalette} 
                                        color={client.color} 
                                        otherColors={otherClientColors} 
                                        onSelect={(color) => {
                                            changeClientColor(client.id,color)
                                            changeProjectColor(client.id,color)
                                            // 前の系統の色に戻らないよう、配下の案件の「1つ前の色」は消す
                                            setPreviousColors(prev => Object.fromEntries(
                                                Object.entries(prev).filter(([id]) => !clientsProjects.some(p => p.id === Number(id)))
                                            ))
                                            setOpenPaletteClientId(null)
                                        }} 
                                    />
                                )}
                                { editingClientId === client.id ? (
                                    <input 
                                        className="name"
                                        ref={clientInputRef}
                                        type="text" 
                                        value={newClientName} 
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => setNewClientName(e.target.value)} 
                                        onKeyDown={(e) => {
                                            if(!isComposing && e.key === 'Enter'){
                                                handleConfirmClientRename()
                                            }
                                        }}
                                        onCompositionStart={() => setIsComposing(true)}
                                        onCompositionEnd={() => setIsComposing(false)}
                                    />
                                ):(
                                    <span className='name' onDoubleClick={(e) => handleStartEditClient(e,client.id,client.name)}>{client.name}</span>
                                )}
                                
                                <div className='p-sidebar__client-edits'>
                                    <button className='c-tooltip' data-tooltip="案件の追加" onClick={() => handleAddProject(client.id,client.color)}><img src="./images/icon_plus.svg" alt="" /></button>
                                    <button className='c-tooltip' data-tooltip="名前の編集" onClick={(e) => handleStartEditClient(e,client.id,client.name)}>
                                        <img src="./images/icon_edit.svg" alt="" />
                                    </button>
                                    <button 
                                        className='c-tooltip' 
                                        data-tooltip="削除" 
                                        onClick={() => {
                                            // アイドル中も currentSegment に案件が残っているので、null のときだけ削除できる
                                            if(currentSegment === null){
                                                setDeleteTarget({ type : 'client', id : client.id, name : client.name})
                                            } else {
                                                setWarning('WARNING_TRACKING_ACTIVE_DELETE')
                                            }
                                        }}>
                                        <img src="./images/icon_delete_white.svg" alt="" />
                                    </button>
                                </div>
                            </p>
                            <div className='p-sidebar__projects'>
                                {activeProjects.map(renderProject)}
                                {completedProjects.length > 0 && (
                                    <button
                                        className='p-sidebar__completed-toggle'
                                        aria-expanded={isCompletedOpen}
                                        onClick={() => handleToggleCompleted(client.id)}
                                    >
                                        <span className={`arrow ${isCompletedOpen ? 'is-open' : ''}`}>▾</span>
                                        完了した案件（{completedProjects.length}）
                                    </button>
                                )}
                                {isCompletedOpen && completedProjects.map(renderProject)}
                            </div>
                        </div>
                    )
                })}
                <button className='p-sidebar__client-add' onClick={handleAddClient}><img src="./images/icon_plus.svg" alt="" />クライアントを追加</button>
            </div>

            <div className="p-sidebar__bottom">

                <div className="p-sidebar__bottom-record">
                    <div className="p-sidebar__bottom-times">
                        <p className={`status ${statusClass}`}>{statusLabel}</p>
                        <p className="time">{formatElapsedTime(elapsedSeconds)}</p>
                    </div>
                    <button 
                        className={`p-sidebar__bottom-button ${statusClass}`} 
                        onClick={buttonAction}
                    >
                        <img src={buttonIcon} alt="" />{buttonLabel}
                    </button>
                </div>

                <button className={`p-sidebar__setting ${ activeTab === 'settings' ? 'is-selected' : ''}`} onClick={() => setActiveTab('settings')}>
                    <img src="./images/icon_settings.svg" alt="" />
                    設定
                </button>
            </div>

            { showWarning && (
                <div className="p-sidebar__caution">
                    <div className="p-sidebar__caution-inner">
                        <button><img src="./images/icon_close.svg" alt="閉じる" /></button>
                        <p>サイドバーから案件を追加してください</p>
                    </div>
                </div>
            )}
            
            { picker && pickerProject && (
                <GradientPicker
                    key={pickerProject.id}
                    color={pickerProject.color}
                    previousColor={previousColors[pickerProject.id]}
                    style={{ left : picker.left, top : picker.top }}
                    onChange={(color) => handleChangeProjectColor(pickerProject.id,picker.baseColor,color)}
                    onUndo={() => handleUndoProjectColor(pickerProject.id,pickerProject.color)}
                />
            )}

            { deleteTarget && (
                <DeleteConfirmModal 
                    deleteTarget={deleteTarget} 
                    setDeleteTarget={setDeleteTarget} 
                    handleDeleteClient={handleDeleteClient} 
                />
                )
            }

            {warning !== null && (
                <WarningPopup
                    message={SIDEBAR_WARNING_MESSAGES[warning]}
                    onClose={() => setWarning(null)}
                />
            )}
        </div>
    )
}