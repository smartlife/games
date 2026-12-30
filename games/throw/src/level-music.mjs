const STORAGE_KEY='throw-fight.level-music';
const TRACKS=[
  {id:'vanguard',detail:'Vanguard'},
  {id:'valors-charge',detail:"Valor’s Charge"},
  {id:'relentless-valor',detail:'Relentless Valor'}
];
const SILENCE={id:'no-music',detail:'No music'};

export class LevelMusicPreferences {
  constructor(storage=()=>globalThis.localStorage){
    this.storage=storage;
    this.unlocked=new Set(['vanguard']);
    this.selected='vanguard';
    try{
      const saved=JSON.parse(this.storage().getItem(STORAGE_KEY));
      if(saved?.unlocked?.includes('valors-charge'))this.unlocked.add('valors-charge');
      if(saved?.unlocked?.includes('relentless-valor')){
        this.unlocked.add('valors-charge');
        this.unlocked.add('relentless-valor');
      }
      if(this.canSelect(saved?.selected))this.selected=saved.selected;
    }catch{/* Storage can be unavailable in private or sandboxed sessions. */}
  }

  canSelect(id){return id===SILENCE.id||this.unlocked.has(id);}

  choices(){
    return [...TRACKS.filter(track=>this.unlocked.has(track.id)),SILENCE].map(track=>({
      ...track,detail:track.detail+(track.id===this.selected?'\nSelected':'')
    }));
  }

  select(id){
    if(!this.canSelect(id))return;
    this.selected=id;
    this.save();
  }

  // Speed earns both campaign rewards on a first clear and selects the higher one.
  completeCampaign(mode){
    const earned=TRACKS.filter(({id})=>!this.unlocked.has(id)&&
      (id==='valors-charge'||(id==='relentless-valor'&&['speed','normal-speed'].includes(mode))));
    if(!earned.length)return [];
    for(const {id} of earned)this.unlocked.add(id);
    this.select(earned.at(-1).id);
    return earned.map(track=>track.detail);
  }

  save(){
    try{
      this.storage().setItem(STORAGE_KEY,JSON.stringify({
        selected:this.selected,unlocked:[...this.unlocked]
      }));
    }catch{/* Keep the current session usable without persistent storage. */}
  }
}

export class LevelMusicPlayer {
  constructor(onBlocked){
    this.onBlocked=onBlocked;
  }

  async play(id){
    this.stop();
    const track=TRACKS.find(track=>track.id===id);
    if(!track)return;
    const request=new AbortController();
    this.request=request;
    try{
      if(!this.context){
        const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;
        this.context=new Audio();
        this.context.addEventListener('statechange',()=>this.updateBlocked());
      }
      this.unlock();
      this.updateBlocked();
      if(this.bufferId!==id){
        const url=new URL(`../assets/music/levels/${id}.ogg`,import.meta.url);
        const response=await fetch(url,{signal:request.signal});
        if(!response.ok)throw new Error(`Unable to load ${id}: HTTP ${response.status}`);
        const buffer=await this.context.decodeAudioData(await response.arrayBuffer());
        if(request.signal.aborted)return;
        this.bufferId=id;
        this.buffer=buffer;
      }
      const source=this.context.createBufferSource();
      const gain=this.context.createGain();
      gain.gain.value=.28;
      source.buffer=this.buffer;
      source.loop=true;
      source.connect(gain);
      gain.connect(this.context.destination);
      source.onended=()=>{source.disconnect();gain.disconnect();};
      source.start();
      this.source=source;
      this.gain=gain;
    }catch(error){
      if(!request.signal.aborted){
        this.stop();
        console.warn('Level music could not start',error);
      }
    }
  }

  unlock(){
    if(this.request&&this.context?.state!=='running'){
      this.context?.resume().catch(()=>this.updateBlocked());
    }
  }

  updateBlocked(){
    this.onBlocked(Boolean(this.request&&this.context.state!=='running'));
  }

  fadeOut(){this.stop(1.5);}

  stop(seconds=0){
    this.request?.abort();
    this.request=null;
    // Schedule both events on the audio clock so the scene transition can
    // proceed immediately, even if rendering temporarily stalls.
    if(this.source && seconds>0 && this.context.state==='running'){
      const now=this.context.currentTime;
      const volume=this.gain.gain;
      volume.setValueAtTime(volume.value,now);
      volume.linearRampToValueAtTime(0,now+seconds);
      this.source.stop(now+seconds);
    }else this.source?.stop();
    this.gain=null;
    this.source=null;
    this.onBlocked(false);
  }
}
