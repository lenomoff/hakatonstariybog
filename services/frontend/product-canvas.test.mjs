import {test} from 'node:test';
import assert from 'node:assert/strict';
import {changedBlocks,summarizeBoard,stageContext} from './product-canvas.mjs';
import {validateMentorInput} from '../backend/mentor.mjs';
test('Canvas sends only changed blocks including explicit clearing',()=>{
 const before={problem:'p',target_audience:'a',idea:'i',solution:'s'};
 assert.deepEqual(changedBlocks(before,{...before,idea:'',solution:'new'}),{idea:'',solution:'new'});
});
test('mentor receives shared notes and linked labels, not drawings or deleted notes',()=>{
 const board=summarizeBoard([{element_id:'a',element:{type:'note',text:'Visible'}},{element_id:'b',element:{type:'note',text:'Hidden'},deleted:true},{element:{type:'stroke',points:[[0,0],[1,1]]}},{element:{type:'arrow',from_id:'a',to_id:'b'}}]);
 assert.equal(board.noteCount,1);assert.equal(board.strokeCount,1);assert.equal(board.arrowCount,1);
 assert.equal(board.links[0].from,'Visible');assert.ok(!JSON.stringify(board).includes('Hidden'));assert.ok(!JSON.stringify(board).includes('points'));
});
test('bounded project and board context fits mentor API even with four-byte Unicode',()=>{
 const x='😀'.repeat(6000); const board=summarizeBoard(Array.from({length:12},(_,i)=>({element_id:String(i),element:{type:'note',text:x.slice(0,800)}})).concat(Array.from({length:10},()=>({element:{type:'arrow',from_id:'0',to_id:'1'}}))));
 const ctx=stageContext({name:x,idea:x,answers:[x,x,x],audience:x,hypotheses:Array(5).fill({text:x,confirm:x,reject:x}),questions:Array(8).fill(x)}, {problem:x,target_audience:x,idea:x,solution:x},board);
 assert.doesNotThrow(()=>validateMentorInput({stage:'planning',message:'test',projectContext:ctx}));
});
